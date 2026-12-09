import {
  type Candle,
  evaluateAISignal,
  type IndicatorSnapshot,
  SYMBOL_SPECS,
  TIMEFRAME_SECONDS,
  type Timeframe,
  type TradingSymbol,
} from '../src/lib/indicators.ts';
import {
  type BotSettingsRow,
  db,
  logExecution,
  type Mt5ConnectionRow,
  type PositionRow,
} from './db.ts';

export interface MarketTick {
  symbol: TradingSymbol;
  bid: number;
  ask: number;
  spreadPoints: number;
  changePct: number;
  timestamp: number;
}

const YAHOO_SYMBOLS: Record<TradingSymbol, string> = {
  XAUUSD: 'GC=F',
  XAGUSD: 'SI=F',
  BTCUSD: 'BTC-USD',
  ETHUSD: 'ETH-USD',
  EURUSD: 'EURUSD=X',
  GBPUSD: 'GBPUSD=X',
  USDJPY: 'JPY=X',
  AUDUSD: 'AUDUSD=X',
  USDCAD: 'CAD=X',
  NZDUSD: 'NZDUSD=X',
  EURJPY: 'EURJPY=X',
  GBPJPY: 'GBPJPY=X',
};

const YAHOO_TF_PARAMS: Record<Timeframe, { interval: string; range: string }> = {
  '1M': { interval: '1m', range: '1d' },
  '5M': { interval: '5m', range: '5d' },
  '15M': { interval: '15m', range: '5d' },
  '30M': { interval: '30m', range: '1mo' },
  '1H': { interval: '1h', range: '1mo' },
  '4H': { interval: '1h', range: '3mo' },
  '1D': { interval: '1d', range: '1y' },
};

class MarketAndTradingEngine {
  private candlesByKey = new Map<string, Candle[]>();
  private ticks = new Map<TradingSymbol, MarketTick>();
  private signals = new Map<string, IndicatorSnapshot>();
  private subscribers = new Set<(event: { type: string; data: unknown }) => void>();
  private loopTimer: NodeJS.Timeout | null = null;
  private tickCounter = 0;
  private lastLiveSyncAt = new Map<string, number>();
  private liveAnchorPrice = new Map<TradingSymbol, number>();
  private lastLiveSpotAt = new Map<TradingSymbol, number>();
  private syncingAll = false;

  constructor() {
    this.initializeAllMarkets();
  }

  private key(symbol: TradingSymbol, tf: Timeframe): string {
    return `${symbol}:${tf}`;
  }

  private initializeAllMarkets(): void {
    const symbols = Object.keys(SYMBOL_SPECS) as TradingSymbol[];
    const timeframes: Timeframe[] = ['1M', '5M', '15M', '30M', '1H', '4H', '1D'];
    const nowSec = Math.floor(Date.now() / 1000);

    for (const symbol of symbols) {
      const spec = SYMBOL_SPECS[symbol];
      // Build 1M candles first so all symbols have coherent base history, then generate TFs cleanly
      for (const tf of timeframes) {
        const stepSec = TIMEFRAME_SECONDS[tf];
        const count = 260;
        const candles: Candle[] = [];
        let price = spec.basePrice * (0.985 + (Math.sin(symbol.length) * 0.005));
        let regime = 1;

        for (let i = count - 1; i >= 0; i--) {
          const t = Math.floor((nowSec - i * stepSec) / stepSec) * stepSec;
          if (i % 45 === 0) {
            regime = Math.sin(i * 0.13 + symbol.charCodeAt(0)) >= 0 ? 1 : -1;
          }
          const tfScale = Math.sqrt(stepSec / 900);
          const drift = regime * spec.volatility * 0.22 * tfScale;
          const shock = (Math.sin(i * 0.71 + symbol.charCodeAt(1)) * 0.5 + (Math.random() - 0.5)) * spec.volatility * tfScale;
          const open = price;
          const close = Math.max(spec.pointSize * 10, open * (1 + drift + shock));
          const wickUp = Math.abs(Math.random() * spec.volatility * tfScale * 0.8) * open;
          const wickDown = Math.abs(Math.random() * spec.volatility * tfScale * 0.8) * open;
          const high = Math.max(open, close) + wickUp;
          const low = Math.min(open, close) - wickDown;

          candles.push({
            time: t,
            open: Number(open.toFixed(spec.decimals)),
            high: Number(high.toFixed(spec.decimals)),
            low: Number(low.toFixed(spec.decimals)),
            close: Number(close.toFixed(spec.decimals)),
            volume: Math.floor(120 + Math.random() * 880),
          });
          price = close;
        }

        // Align latest close across timeframes toward spec.basePrice neighborhood
        this.candlesByKey.set(this.key(symbol, tf), candles);
      }

      const latest15 = this.candlesByKey.get(this.key(symbol, '15M'))!;
      const lastClose = latest15[latest15.length - 1].close;
      const spreadPts = spec.baseSpreadPoints;
      const spreadVal = spreadPts * spec.pointSize;

      this.ticks.set(symbol, {
        symbol,
        bid: Number(lastClose.toFixed(spec.decimals)),
        ask: Number((lastClose + spreadVal).toFixed(spec.decimals)),
        spreadPoints: spreadPts,
        changePct: Number((((lastClose - latest15[0].open) / latest15[0].open) * 100).toFixed(2)),
        timestamp: Date.now(),
      });

      for (const tf of timeframes) {
        const c = this.candlesByKey.get(this.key(symbol, tf))!;
        this.signals.set(this.key(symbol, tf), evaluateAISignal(symbol, tf, c, spreadPts));
      }
    }
  }

  public start(): void {
    if (this.loopTimer) return;
    void this.refreshAllLiveSpots();
    this.loopTimer = setInterval(() => {
      this.stepMarkets();
      this.evaluateActiveAccounts();
      if (this.tickCounter % 6 === 0) {
        void this.refreshAllLiveSpots();
      }
    }, 1500);
  }

  public async ensureFreshChart(symbol: TradingSymbol, tf: Timeframe): Promise<void> {
    const k = this.key(symbol, tf);
    const last = this.lastLiveSyncAt.get(k) ?? 0;
    if (Date.now() - last > 10000) {
      await this.refreshChartFromLive(symbol, tf);
    }
  }

  public async refreshAllLiveSpots(): Promise<void> {
    if (this.syncingAll) return;
    this.syncingAll = true;
    try {
      const symbols = Object.keys(SYMBOL_SPECS) as TradingSymbol[];
      await Promise.allSettled(symbols.map((sym) => this.refreshChartFromLive(sym, '15M')));
    } finally {
      this.syncingAll = false;
    }
  }

  public async refreshChartFromLive(symbol: TradingSymbol, tf: Timeframe): Promise<boolean> {
    const ySym = YAHOO_SYMBOLS[symbol];
    const params = YAHOO_TF_PARAMS[tf];
    const spec = SYMBOL_SPECS[symbol];
    if (!ySym || !params || !spec) return false;

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 4000);
    try {
      const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(
        ySym
      )}?interval=${params.interval}&range=${params.range}`;
      const res = await fetch(url, {
        headers: { 'User-Agent': 'Mozilla/5.0' },
        signal: controller.signal,
      });
      if (!res.ok) return false;

      const json = (await res.json()) as {
        chart?: {
          result?: Array<{
            meta?: { regularMarketPrice?: number; chartPreviousClose?: number };
            timestamp?: number[];
            indicators?: {
              quote?: Array<{
                open?: Array<number | null>;
                high?: Array<number | null>;
                low?: Array<number | null>;
                close?: Array<number | null>;
                volume?: Array<number | null>;
              }>;
            };
          }>;
        };
      };

      const result = json.chart?.result?.[0];
      const ts = result?.timestamp;
      const quote = result?.indicators?.quote?.[0];
      if (!result || !ts || !quote || ts.length === 0) return false;

      let parsed: Candle[] = [];
      for (let i = 0; i < ts.length; i++) {
        const o = quote.open?.[i];
        const h = quote.high?.[i];
        const l = quote.low?.[i];
        const c = quote.close?.[i];
        if (o == null || h == null || l == null || c == null) continue;
        parsed.push({
          time: ts[i],
          open: Number(o.toFixed(spec.decimals)),
          high: Number(h.toFixed(spec.decimals)),
          low: Number(l.toFixed(spec.decimals)),
          close: Number(c.toFixed(spec.decimals)),
          volume: Math.max(10, Math.round(quote.volume?.[i] ?? 120)),
        });
      }

      if (parsed.length < 20) return false;

      if (tf === '4H') {
        const bucketMap = new Map<number, Candle>();
        for (const bar of parsed) {
          const b = Math.floor(bar.time / 14400) * 14400;
          const existing = bucketMap.get(b);
          if (!existing) {
            bucketMap.set(b, { ...bar, time: b });
          } else {
            existing.high = Number(Math.max(existing.high, bar.high).toFixed(spec.decimals));
            existing.low = Number(Math.min(existing.low, bar.low).toFixed(spec.decimals));
            existing.close = bar.close;
            existing.volume += bar.volume;
          }
        }
        parsed = Array.from(bucketMap.values()).sort((a, b) => a.time - b.time);
      }

      const trimmed = parsed.slice(-260);
      const livePriceRaw = result.meta?.regularMarketPrice;
      const livePrice =
        typeof livePriceRaw === 'number' && Number.isFinite(livePriceRaw) && livePriceRaw > 0
          ? Number(livePriceRaw.toFixed(spec.decimals))
          : trimmed[trimmed.length - 1].close;

      const lastCandle = trimmed[trimmed.length - 1];
      lastCandle.close = livePrice;
      lastCandle.high = Number(Math.max(lastCandle.high, livePrice).toFixed(spec.decimals));
      lastCandle.low = Number(Math.min(lastCandle.low, livePrice).toFixed(spec.decimals));

      this.candlesByKey.set(this.key(symbol, tf), trimmed);
      this.lastLiveSyncAt.set(this.key(symbol, tf), Date.now());
      this.liveAnchorPrice.set(symbol, livePrice);
      this.lastLiveSpotAt.set(symbol, Date.now());

      const prevClose = result.meta?.chartPreviousClose ?? trimmed[0].open;
      const currentTick = this.ticks.get(symbol);
      const spreadPts = currentTick?.spreadPoints ?? spec.baseSpreadPoints;
      const ask = Number((livePrice + spreadPts * spec.pointSize).toFixed(spec.decimals));
      this.ticks.set(symbol, {
        symbol,
        bid: livePrice,
        ask,
        spreadPoints: spreadPts,
        changePct: prevClose > 0 ? Number((((livePrice - prevClose) / prevClose) * 100).toFixed(2)) : 0,
        timestamp: Date.now(),
      });

      this.signals.set(this.key(symbol, tf), evaluateAISignal(symbol, tf, trimmed, spreadPts));
      return true;
    } catch {
      return false;
    } finally {
      clearTimeout(timer);
    }
  }

  public stop(): void {
    if (this.loopTimer) {
      clearInterval(this.loopTimer);
      this.loopTimer = null;
    }
  }

  public subscribe(fn: (event: { type: string; data: unknown }) => void): () => void {
    this.subscribers.add(fn);
    return () => this.subscribers.delete(fn);
  }

  private broadcast(type: string, data: unknown): void {
    for (const fn of this.subscribers) {
      try {
        fn({ type, data });
      } catch {
        // Ignore broken listener
      }
    }
  }

  public applyExternalMt5Tick(symbol: TradingSymbol, bid: number, ask: number): void {
    const spec = SYMBOL_SPECS[symbol];
    if (!spec || !Number.isFinite(bid) || !Number.isFinite(ask) || bid <= 0) return;
    const spreadPoints = Math.max(1, Math.round((ask - bid) / spec.pointSize));
    const existing = this.ticks.get(symbol);
    const prevOpen = this.candlesByKey.get(this.key(symbol, '1D'))?.[0]?.open ?? bid;
    this.ticks.set(symbol, {
      symbol,
      bid: Number(bid.toFixed(spec.decimals)),
      ask: Number(ask.toFixed(spec.decimals)),
      spreadPoints,
      changePct: Number((((bid - prevOpen) / prevOpen) * 100).toFixed(2)),
      timestamp: Date.now(),
    });
    if (existing) {
      this.updateCandlesWithPrice(symbol, bid);
    }
  }

  private updateCandlesWithPrice(symbol: TradingSymbol, price: number): void {
    const spec = SYMBOL_SPECS[symbol];
    const nowSec = Math.floor(Date.now() / 1000);
    const timeframes: Timeframe[] = ['1M', '5M', '15M', '30M', '1H', '4H', '1D'];
    for (const tf of timeframes) {
      const list = this.candlesByKey.get(this.key(symbol, tf));
      if (!list || list.length === 0) continue;
      const step = TIMEFRAME_SECONDS[tf];
      const bucket = Math.floor(nowSec / step) * step;
      const last = list[list.length - 1];
      if (bucket > last.time) {
        list.push({
          time: bucket,
          open: last.close,
          high: Math.max(last.close, price),
          low: Math.min(last.close, price),
          close: Number(price.toFixed(spec.decimals)),
          volume: Math.floor(40 + Math.random() * 160),
        });
        if (list.length > 320) list.shift();
      } else {
        last.close = Number(price.toFixed(spec.decimals));
        last.high = Number(Math.max(last.high, price).toFixed(spec.decimals));
        last.low = Number(Math.min(last.low, price).toFixed(spec.decimals));
        last.volume += Math.floor(1 + Math.random() * 14);
      }
    }
  }

  private stepMarkets(): void {
    this.tickCounter++;
    const symbols = Object.keys(SYMBOL_SPECS) as TradingSymbol[];
    const updatedTicks: MarketTick[] = [];

    for (const symbol of symbols) {
      const spec = SYMBOL_SPECS[symbol];
      const tick = this.ticks.get(symbol)!;
      const anchor = this.liveAnchorPrice.get(symbol) ?? spec.basePrice;
      const hasFreshLive = Date.now() - (this.lastLiveSpotAt.get(symbol) ?? 0) < 45000;
      const dev = (tick.bid - anchor) / anchor;
      const revert = -dev * (hasFreshLive ? 0.25 : 0.018);
      const drift = Math.sin(this.tickCounter * 0.06 + symbol.charCodeAt(0)) * spec.volatility * (hasFreshLive ? 0.025 : 0.14);
      const noise = (Math.random() - 0.5) * spec.volatility * (hasFreshLive ? 0.08 : 0.36);
      const nextBid = Number(Math.max(spec.pointSize * 10, tick.bid * (1 + revert + drift + noise)).toFixed(spec.decimals));
      const spreadJitter = Math.max(4, Math.min(Math.max(12, spec.baseSpreadPoints + 6), Math.round(spec.baseSpreadPoints + (Math.random() - 0.45) * spec.baseSpreadPoints * 0.35)));
      const nextAsk = Number((nextBid + spreadJitter * spec.pointSize).toFixed(spec.decimals));

      const dayCandles = this.candlesByKey.get(this.key(symbol, '1D'))!;
      const refOpen = dayCandles[Math.max(0, dayCandles.length - 2)]?.open ?? nextBid;

      const nextTick: MarketTick = {
        symbol,
        bid: nextBid,
        ask: nextAsk,
        spreadPoints: spreadJitter,
        changePct: Number((((nextBid - refOpen) / refOpen) * 100).toFixed(2)),
        timestamp: Date.now(),
      };
      this.ticks.set(symbol, nextTick);
      updatedTicks.push(nextTick);
      this.updateCandlesWithPrice(symbol, nextBid);

      // Re-evaluate 15M & 5M AI signals frequently
      if (this.tickCounter % 2 === 0) {
        for (const tf of ['1M', '5M', '15M', '30M', '1H', '4H', '1D'] as Timeframe[]) {
          const c = this.candlesByKey.get(this.key(symbol, tf))!;
          this.signals.set(this.key(symbol, tf), evaluateAISignal(symbol, tf, c, spreadJitter));
        }
      }
    }

    this.broadcast('market:ticks', {
      ticks: updatedTicks,
      signals: this.getAllSignals('15M'),
    });
  }

  public getCandles(symbol: TradingSymbol, tf: Timeframe): Candle[] {
    return this.candlesByKey.get(this.key(symbol, tf)) ?? [];
  }

  public getTicks(): MarketTick[] {
    return Array.from(this.ticks.values());
  }

  public getTick(symbol: TradingSymbol): MarketTick {
    return this.ticks.get(symbol)!;
  }

  public getSignal(symbol: TradingSymbol, tf: Timeframe): IndicatorSnapshot {
    return this.signals.get(this.key(symbol, tf))!;
  }

  public getAllSignals(tf: Timeframe = '15M'): IndicatorSnapshot[] {
    const symbols = Object.keys(SYMBOL_SPECS) as TradingSymbol[];
    return symbols.map((sym) => this.signals.get(this.key(sym, tf))!);
  }

  public calculateLotSize(
    symbol: TradingSymbol,
    equity: number,
    settings: BotSettingsRow
  ): number {
    if (!settings.auto_lot_size) {
      return Math.max(0.01, Math.min(50, Number(settings.fixed_lot_size.toFixed(2))));
    }
    const spec = SYMBOL_SPECS[symbol];
    const riskUsd = Math.max(5, equity * (settings.risk_percent / 100));
    const slPips = Math.max(5, settings.sl_pips);
    const rawLot = riskUsd / (slPips * spec.pipValuePerLot);
    return Math.max(0.01, Math.min(20, Number(rawLot.toFixed(2))));
  }

  public checkRiskGuards(
    userId: number,
    settings: BotSettingsRow,
    conn: Mt5ConnectionRow,
    spreadPoints: number
  ): { allowed: boolean; reason?: string } {
    if (settings.emergency_stop_active) {
      return { allowed: false, reason: 'Emergency STOP is active.' };
    }
    if (settings.account_mode === 'REAL' && !settings.real_trading_confirmed) {
      return { allowed: false, reason: 'Real-money mode requires explicit owner confirmation.' };
    }
    if (spreadPoints > settings.max_spread_points) {
      return {
        allowed: false,
        reason: `Spread (${spreadPoints} pts) exceeds max spread filter (${settings.max_spread_points} pts).`,
      };
    }

    const openCountRow = db
      .prepare("SELECT COUNT(*) as cnt FROM positions WHERE user_id = ? AND status = 'OPEN'")
      .get(userId) as { cnt: number };
    const effectiveMaxOpen = Math.min(10, settings.max_open_trades);
    if (openCountRow.cnt >= effectiveMaxOpen) {
      return { allowed: false, reason: `Maximum open positions (${effectiveMaxOpen}) reached.` };
    }

    const startOfDay = new Date();
    startOfDay.setUTCHours(0, 0, 0, 0);
    const dayStartMs = startOfDay.getTime();

    const todayStats = db
      .prepare(
        "SELECT COUNT(*) as cnt, COALESCE(SUM(profit_usd), 0) as pnl FROM positions WHERE user_id = ? AND opened_at >= ?"
      )
      .get(userId, dayStartMs) as { cnt: number; pnl: number };

    if (todayStats.cnt >= settings.daily_trade_limit) {
      return { allowed: false, reason: `Daily trading limit (${settings.daily_trade_limit}) reached.` };
    }
    if (todayStats.pnl <= -Math.abs(settings.max_daily_loss_usd)) {
      return {
        allowed: false,
        reason: `Maximum daily loss limit ($${settings.max_daily_loss_usd}) breached.`,
      };
    }

    const drawdownPct = conn.balance > 0 ? ((conn.balance - conn.equity) / conn.balance) * 100 : 0;
    if (drawdownPct >= settings.max_drawdown_pct) {
      return {
        allowed: false,
        reason: `Maximum account drawdown (${settings.max_drawdown_pct}%) reached.`,
      };
    }

    const recentClosed = db
      .prepare(
        "SELECT profit_usd FROM positions WHERE user_id = ? AND status = 'CLOSED' ORDER BY closed_at DESC LIMIT ?"
      )
      .all(userId, settings.max_consecutive_losses) as Array<{ profit_usd: number }>;

    if (
      recentClosed.length >= settings.max_consecutive_losses &&
      recentClosed.every((r) => r.profit_usd < 0)
    ) {
      return {
        allowed: false,
        reason: `Consecutive-loss protection triggered (${settings.max_consecutive_losses} losses in a row).`,
      };
    }

    // Session & News checks
    try {
      const sessions = JSON.parse(settings.trading_sessions) as {
        tokyo?: boolean;
        london?: boolean;
        newYork?: boolean;
      };
      const utcHour = new Date().getUTCHours();
      const inTokyo = utcHour >= 0 && utcHour < 9;
      const inLondon = utcHour >= 7 && utcHour < 16;
      const inNY = utcHour >= 12 && utcHour < 21;
      const sessionActive =
        (sessions.tokyo && inTokyo) ||
        (sessions.london && inLondon) ||
        (sessions.newYork && inNY) ||
        // Allow off-hours crypto/24h fallback only if all three are enabled
        (sessions.tokyo && sessions.london && sessions.newYork);
      if (!sessionActive) {
        return { allowed: false, reason: 'Outside configured trading sessions.' };
      }
    } catch {
      // Ignore malformed session JSON
    }

    return { allowed: true };
  }

  public openTrade(params: {
    userId: number;
    symbol: TradingSymbol;
    side: 'BUY' | 'SELL';
    timeframe: Timeframe;
    lotSize?: number;
    slPrice?: number;
    tpPrice?: number;
    confidence?: number;
    reasons?: string[];
    source: 'AI_ENGINE' | 'MANUAL';
  }): { ok: boolean; position?: PositionRow; error?: string } {
    const settings = db
      .prepare('SELECT * FROM bot_settings WHERE user_id = ?')
      .get(params.userId) as BotSettingsRow | undefined;
    const conn = db
      .prepare('SELECT * FROM mt5_connections WHERE user_id = ?')
      .get(params.userId) as Mt5ConnectionRow | undefined;

    if (!settings || !conn) {
      return { ok: false, error: 'Account settings or MT5 connection not initialized.' };
    }

    const tick = this.getTick(params.symbol);
    const guard = this.checkRiskGuards(params.userId, settings, conn, tick.spreadPoints);
    if (!guard.allowed) {
      return { ok: false, error: guard.reason };
    }

    const spec = SYMBOL_SPECS[params.symbol];
    const entry = params.side === 'BUY' ? tick.ask : tick.bid;
    const lot = params.lotSize ?? this.calculateLotSize(params.symbol, conn.equity, settings);
    const slDist = settings.sl_pips * spec.pipSize;
    const tpDist = settings.tp_pips * spec.pipSize;

    const slPrice =
      params.slPrice ??
      Number((params.side === 'BUY' ? entry - slDist : entry + slDist).toFixed(spec.decimals));
    const tpPrice =
      params.tpPrice ??
      Number((params.side === 'BUY' ? entry + tpDist : entry - tpDist).toFixed(spec.decimals));

    const ticket = `MT5-${Math.floor(100000 + Math.random() * 899999)}`;
    const now = Date.now();

    const res = db
      .prepare(
        `INSERT INTO positions (
          user_id, mt5_ticket, symbol, side, timeframe, status, lot_size,
          entry_price, current_price, sl_price, tp_price, break_even_applied,
          trailing_high_water, profit_usd, ai_confidence, ai_reasons, opened_at
        ) VALUES (?, ?, ?, ?, ?, 'OPEN', ?, ?, ?, ?, ?, 0, ?, 0, ?, ?, ?)`
      )
      .run(
        params.userId,
        ticket,
        params.symbol,
        params.side,
        params.timeframe,
        lot,
        entry,
        entry,
        slPrice,
        tpPrice,
        entry,
        params.confidence ?? 75,
        JSON.stringify(params.reasons ?? ['Multi-confirmation trade entry']),
        now
      );

    const posId = Number(res.lastInsertRowid);

    // Queue command for real Exness MT5 EA
    db.prepare(
      'INSERT INTO ea_commands (user_id, command_type, payload, status, created_at) VALUES (?, ?, ?, ?, ?)'
    ).run(
      params.userId,
      'OPEN_ORDER',
      JSON.stringify({
        positionId: posId,
        ticket,
        symbol: params.symbol,
        side: params.side,
        lot,
        sl: slPrice,
        tp: tpPrice,
      }),
      'PENDING',
      now
    );

    logExecution(
      params.userId,
      'TRADE',
      params.source,
      `Opened ${params.side} ${lot} ${params.symbol} @ ${entry} (SL ${slPrice}, TP ${tpPrice})`
    );

    const position = db.prepare('SELECT * FROM positions WHERE id = ?').get(posId) as unknown as PositionRow;
    this.broadcast(`user:${params.userId}:positions`, { action: 'OPENED', position });
    return { ok: true, position };
  }

  public closePosition(userId: number, positionId: number, reason: string): PositionRow | null {
    const pos = db
      .prepare("SELECT * FROM positions WHERE id = ? AND user_id = ? AND status = 'OPEN'")
      .get(positionId, userId) as PositionRow | undefined;
    if (!pos) return null;

    const spec = SYMBOL_SPECS[pos.symbol as TradingSymbol];
    const tick = this.getTick(pos.symbol as TradingSymbol);
    const exitPrice = pos.side === 'BUY' ? tick.bid : tick.ask;
    const priceDiff = pos.side === 'BUY' ? exitPrice - pos.entry_price : pos.entry_price - exitPrice;
    const pips = priceDiff / spec.pipSize;
    const profitUsd = Number((pips * spec.pipValuePerLot * pos.lot_size).toFixed(2));
    const now = Date.now();

    db.prepare(
      `UPDATE positions
       SET status = 'CLOSED', current_price = ?, exit_price = ?, profit_usd = ?, close_reason = ?, closed_at = ?
       WHERE id = ?`
    ).run(exitPrice, exitPrice, profitUsd, reason, now, positionId);

    // Update account balance & equity
    db.prepare(
      'UPDATE mt5_connections SET balance = ROUND(balance + ?, 2), free_margin = ROUND(free_margin + ?, 2) WHERE user_id = ?'
    ).run(profitUsd, profitUsd, userId);

    db.prepare(
      'INSERT INTO ea_commands (user_id, command_type, payload, status, created_at) VALUES (?, ?, ?, ?, ?)'
    ).run(
      userId,
      'CLOSE_POSITION',
      JSON.stringify({ positionId, ticket: pos.mt5_ticket, symbol: pos.symbol, reason }),
      'PENDING',
      now
    );

    logExecution(
      userId,
      'TRADE',
      'POSITION_MANAGER',
      `Closed ${pos.side} ${pos.lot_size} ${pos.symbol} @ ${exitPrice} (${reason}) P&L: ${profitUsd >= 0 ? '+' : ''}$${profitUsd}`
    );

    const updated = db.prepare('SELECT * FROM positions WHERE id = ?').get(positionId) as unknown as PositionRow;
    this.broadcast(`user:${userId}:positions`, { action: 'CLOSED', position: updated });
    return updated;
  }

  private evaluateActiveAccounts(): void {
    const users = db.prepare('SELECT user_id FROM bot_settings').all() as Array<{ user_id: number }>;

    for (const { user_id: userId } of users) {
      const settings = db
        .prepare('SELECT * FROM bot_settings WHERE user_id = ?')
        .get(userId) as BotSettingsRow | undefined;
      const conn = db
        .prepare('SELECT * FROM mt5_connections WHERE user_id = ?')
        .get(userId) as Mt5ConnectionRow | undefined;
      if (!settings || !conn) continue;

      const openPositions = db
        .prepare("SELECT * FROM positions WHERE user_id = ? AND status = 'OPEN'")
        .all(userId) as unknown as PositionRow[];

      let totalFloatingPnl = 0;

      for (const pos of openPositions) {
        const spec = SYMBOL_SPECS[pos.symbol as TradingSymbol];
        const tick = this.getTick(pos.symbol as TradingSymbol);
        const mark = pos.side === 'BUY' ? tick.bid : tick.ask;
        const diff = pos.side === 'BUY' ? mark - pos.entry_price : pos.entry_price - mark;
        const pips = diff / spec.pipSize;
        const floatingPnl = Number((pips * spec.pipValuePerLot * pos.lot_size).toFixed(2));
        totalFloatingPnl += floatingPnl;

        let newSl = pos.sl_price;
        let breakEvenApplied = pos.break_even_applied;
        let highWater = pos.trailing_high_water || pos.entry_price;

        if (pos.side === 'BUY') {
          if (mark > highWater) highWater = mark;
        } else if (mark < highWater || highWater === 0) {
          highWater = mark;
        }

        // Smart early Break-Even management (protects green moves at 38% of TP distance or configured trigger)
        const posTpPips = Math.abs(pos.tp_price - pos.entry_price) / spec.pipSize;
        const effectiveBeTrigger = Math.max(
          4,
          Math.min(settings.break_even_trigger_pips, posTpPips * 0.38)
        );
        if (settings.break_even_enabled && !breakEvenApplied && pips >= effectiveBeTrigger) {
          const buffer = spec.pipSize * 2;
          newSl = Number(
            (pos.side === 'BUY' ? pos.entry_price + buffer : pos.entry_price - buffer).toFixed(
              spec.decimals
            )
          );
          breakEvenApplied = 1;
          logExecution(
            userId,
            'INFO',
            'POSITION_MANAGER',
            `Break-even activated on ${pos.symbol} (${pos.mt5_ticket}) SL moved to ${newSl}`
          );
        }

        // Trailing Stop Loss
        if (settings.trailing_stop_enabled && pips > settings.trailing_stop_pips) {
          const trailDist = settings.trailing_stop_pips * spec.pipSize;
          if (pos.side === 'BUY') {
            const candidate = Number((highWater - trailDist).toFixed(spec.decimals));
            if (candidate > newSl) newSl = candidate;
          } else {
            const candidate = Number((highWater + trailDist).toFixed(spec.decimals));
            if (candidate < newSl) newSl = candidate;
          }
        }

        // Check Exit Conditions: SL, TP, Max Holding Duration, Opposite Strong Signal
        let closeReason: string | null = null;
        if (pos.side === 'BUY') {
          if (mark <= newSl) closeReason = breakEvenApplied && newSl > pos.entry_price ? 'TRAILING_STOP' : 'SL';
          else if (mark >= pos.tp_price) closeReason = 'TP';
        } else {
          if (mark >= newSl) closeReason = breakEvenApplied && newSl < pos.entry_price ? 'TRAILING_STOP' : 'SL';
          else if (mark <= pos.tp_price) closeReason = 'TP';
        }

        const ageMinutes = (Date.now() - pos.opened_at) / 60000;
        if (!closeReason && ageMinutes >= settings.max_holding_minutes) {
          closeReason = 'MAX_DURATION';
        }

        if (!closeReason) {
          const sig = this.getSignal(pos.symbol as TradingSymbol, (pos.timeframe as Timeframe) || '15M');
          if (
            sig &&
            sig.confidence >= 80 &&
            ((pos.side === 'BUY' && sig.signal === 'SELL') ||
              (pos.side === 'SELL' && sig.signal === 'BUY'))
          ) {
            closeReason = 'SIGNAL_REVERSAL';
          }
        }

        if (closeReason) {
          this.closePosition(userId, pos.id, closeReason);
        } else {
          db.prepare(
            `UPDATE positions
             SET current_price = ?, profit_usd = ?, sl_price = ?, break_even_applied = ?, trailing_high_water = ?
             WHERE id = ?`
          ).run(mark, floatingPnl, newSl, breakEvenApplied, highWater, pos.id);
        }
      }

      const updatedEquity = Number((conn.balance + totalFloatingPnl).toFixed(2));
      db.prepare('UPDATE mt5_connections SET equity = ?, free_margin = ? WHERE user_id = ?').run(
        updatedEquity,
        Number(Math.max(0, updatedEquity - conn.margin).toFixed(2)),
        userId
      );

      // AI Auto-Trading Execution Cycle (opens across all pairs with clean setups up to max_open_trades)
      if (
        (this.tickCounter % 3 === 0 || (this.tickCounter === 2 && openPositions.length === 0)) &&
        settings.auto_trading_enabled &&
        !settings.emergency_stop_active
      ) {
        const bestBySymbol = new Map<TradingSymbol, IndicatorSnapshot>();
        for (const tf of ['15M', '5M', '30M', '1H'] as Timeframe[]) {
          for (const sig of this.getAllSignals(tf)) {
            if (sig.signal === 'HOLD' || sig.confidence < 85 || sig.marketDanger) continue;
            const prev = bestBySymbol.get(sig.symbol);
            if (!prev || sig.confidence > prev.confidence) {
              bestBySymbol.set(sig.symbol, sig);
            }
          }
        }

        const activeSignals = Array.from(bestBySymbol.values()).sort(
          (a, b) => b.confidence - a.confidence
        );
        const openSymbols = new Set<string>(openPositions.map((p) => p.symbol));

        for (const sig of activeSignals) {
          if (openSymbols.has(sig.symbol)) continue;

          const res = this.openTrade({
            userId,
            symbol: sig.symbol,
            side: sig.signal as 'BUY' | 'SELL',
            timeframe: sig.timeframe,
            slPrice: sig.slPrice,
            tpPrice: sig.tpPrice,
            confidence: sig.confidence,
            reasons: sig.reasons,
            source: 'AI_ENGINE',
          });
          if (res.ok) {
            openSymbols.add(sig.symbol);
          } else {
            break; // Stop only when risk/max-position limit is reached
          }
        }
      }
    }
  }
}

export const marketEngine = new MarketAndTradingEngine();
