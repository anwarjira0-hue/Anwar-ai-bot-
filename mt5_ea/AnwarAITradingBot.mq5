//+------------------------------------------------------------------+
//|                                          AnwarAITradingBot.mq5   |
//|                                   ANWAR AI TRADING BOT - Exness  |
//|         Autonomous MT5 Expert Advisor + Backend Bridge Client    |
//+------------------------------------------------------------------+
#property copyright "ANWAR AI TRADING BOT"
#property version   "1.00"
#property strict

#include <Trade\Trade.mqh>

input string   InpBackendUrl      = "https://YOUR_BACKEND_DOMAIN"; // Backend Base URL (Add to MT5 Tools -> Options -> Expert Advisors -> Allow WebRequest)
input string   InpMt5ApiKey       = "PASTE_YOUR_ANWAR_MT5_API_KEY"; // Generated in App Settings -> MT5 Bridge
input int      InpMagicNumber     = 2026088;                        // Unique EA Magic Number
input int      InpPollIntervalSec = 2;                              // Heartbeat & Command Poll Interval (sec)
input int      InpMaxOpenTrades   = 10;                             // Hard cap of 10 open trades
input double   InpMaxSpreadPts    = 45.0;                           // Maximum allowed spread in points
input bool     InpEnableTrail     = true;                           // Local autonomous trailing stop
input double   InpTrailPoints     = 180.0;                          // Trailing stop distance in points
input bool     InpEnableBreakEven = true;                           // Local autonomous break-even
input double   InpBreakEvenTrig   = 200.0;                          // Break-even trigger in points

CTrade   trade;
bool     g_emergencyStopped = false;
datetime g_lastPollTime     = 0;
datetime g_lastHistorySync  = 0;

string SymbolsWatched[] = {"XAUUSD", "XAGUSD", "BTCUSD", "ETHUSD", "EURUSD", "GBPUSD", "USDJPY", "AUDUSD", "USDCAD", "NZDUSD", "EURJPY", "GBPJPY"};

//+------------------------------------------------------------------+
//| Expert initialization function                                   |
//+------------------------------------------------------------------+
int OnInit()
{
   trade.SetExpertMagicNumber(InpMagicNumber);
   trade.SetDeviationInPoints(25);
   EventSetTimer(InpPollIntervalSec);
   Print("Anwar ai bot EA initialized on ", AccountInfoString(ACCOUNT_SERVER),
         " | Account: ", AccountInfoInteger(ACCOUNT_LOGIN));
   return(INIT_SUCCEEDED);
}

//+------------------------------------------------------------------+
//| Expert deinitialization function                                 |
//+------------------------------------------------------------------+
void OnDeinit(const int reason)
{
   EventKillTimer();
}

//+------------------------------------------------------------------+
//| Timer loop (runs independently even when Android app is closed)  |
//+------------------------------------------------------------------+
void OnTimer()
{
   if(InpEnableBreakEven || InpEnableTrail)
      ManageOpenPositionsLocally();

   SendHeartbeatAndPollCommands();

   if(TimeCurrent() - g_lastHistorySync >= 30)
   {
      SyncClosedDealsHistory();
      g_lastHistorySync = TimeCurrent();
   }
}

//+------------------------------------------------------------------+
//| Local autonomous Break-Even & Trailing Stop protection           |
//+------------------------------------------------------------------+
void ManageOpenPositionsLocally()
{
   int total = PositionsTotal();
   for(int i = total - 1; i >= 0; i--)
   {
      ulong ticket = PositionGetTicket(i);
      if(!PositionSelectByTicket(ticket)) continue;
      if(PositionGetInteger(POSITION_MAGIC) != InpMagicNumber) continue;

      string sym    = PositionGetString(POSITION_SYMBOL);
      long   type   = PositionGetInteger(POSITION_TYPE);
      double openP  = PositionGetDouble(POSITION_PRICE_OPEN);
      double sl     = PositionGetDouble(POSITION_SL);
      double tp     = PositionGetDouble(POSITION_TP);
      double point  = SymbolInfoDouble(sym, SYMBOL_POINT);
      double bid    = SymbolInfoDouble(sym, SYMBOL_BID);
      double ask    = SymbolInfoDouble(sym, SYMBOL_ASK);

      if(point <= 0) continue;

      if(type == POSITION_TYPE_BUY)
      {
         double gainPts = (bid - openP) / point;
         if(InpEnableBreakEven && gainPts >= InpBreakEvenTrig && (sl < openP || sl == 0))
         {
            double beSl = NormalizeDouble(openP + 10 * point, (int)SymbolInfoInteger(sym, SYMBOL_DIGITS));
            trade.PositionModify(ticket, beSl, tp);
            sl = beSl;
         }
         if(InpEnableTrail && gainPts > InpTrailPoints)
         {
            double newSl = NormalizeDouble(bid - InpTrailPoints * point, (int)SymbolInfoInteger(sym, SYMBOL_DIGITS));
            if(newSl > sl) trade.PositionModify(ticket, newSl, tp);
         }
      }
      else if(type == POSITION_TYPE_SELL)
      {
         double gainPts = (openP - ask) / point;
         if(InpEnableBreakEven && gainPts >= InpBreakEvenTrig && (sl > openP || sl == 0))
         {
            double beSl = NormalizeDouble(openP - 10 * point, (int)SymbolInfoInteger(sym, SYMBOL_DIGITS));
            trade.PositionModify(ticket, beSl, tp);
            sl = beSl;
         }
         if(InpEnableTrail && gainPts > InpTrailPoints)
         {
            double newSl = NormalizeDouble(ask + InpTrailPoints * point, (int)SymbolInfoInteger(sym, SYMBOL_DIGITS));
            if(sl == 0 || newSl < sl) trade.PositionModify(ticket, newSl, tp);
         }
      }
   }
}

//+------------------------------------------------------------------+
//| Build live ticks JSON & exchange state with Backend API          |
//+------------------------------------------------------------------+
void SendHeartbeatAndPollCommands()
{
   string ticksJson = "[";
   int added = 0;
   for(int i = 0; i < ArraySize(SymbolsWatched); i++)
   {
      string sym = SymbolsWatched[i];
      if(!SymbolSelect(sym, true)) continue;
      double bid = SymbolInfoDouble(sym, SYMBOL_BID);
      double ask = SymbolInfoDouble(sym, SYMBOL_ASK);
      if(bid <= 0 || ask <= 0) continue;
      if(added > 0) ticksJson += ",";
      ticksJson += StringFormat("{\"symbol\":\"%s\",\"bid\":%.5f,\"ask\":%.5f}", sym, bid, ask);
      added++;
   }
   ticksJson += "]";

   string body = StringFormat(
      "{\"accountNumber\":\"%I64d\",\"brokerServer\":\"%s\",\"balance\":%.2f,\"equity\":%.2f,\"margin\":%.2f,\"freeMargin\":%.2f,\"eaVersion\":\"AnwarAI-EA-1.0\",\"ticks\":%s}",
      AccountInfoInteger(ACCOUNT_LOGIN),
      AccountInfoString(ACCOUNT_SERVER),
      AccountInfoDouble(ACCOUNT_BALANCE),
      AccountInfoDouble(ACCOUNT_EQUITY),
      AccountInfoDouble(ACCOUNT_MARGIN),
      AccountInfoDouble(ACCOUNT_MARGIN_FREE),
      ticksJson
   );

   string response = "";
   int status = HttpPost("/api/mt5/heartbeat", body, response);
   if(status != 200)
   {
      Print("Heartbeat HTTP error: ", status, " | ", response);
      return;
   }

   if(StringFind(response, "\"emergency_stop_active\":1") >= 0)
      g_emergencyStopped = true;
   else if(StringFind(response, "\"emergency_stop_active\":0") >= 0)
      g_emergencyStopped = false;

   ProcessPendingCommands(response);
}

//+------------------------------------------------------------------+
//| Lightweight JSON command parser & MT5 order execution            |
//+------------------------------------------------------------------+
void ProcessPendingCommands(string json)
{
   int searchPos = 0;
   while(true)
   {
      int idKey = StringFind(json, "\"id\":", searchPos);
      if(idKey < 0) break;

      int commaPos = StringFind(json, ",", idKey);
      long cmdId = StringToInteger(StringSubstr(json, idKey + 5, commaPos - (idKey + 5)));
      string cmdType = ExtractJsonString(json, "\"type\":\"", idKey);

      bool ok = false;
      string err = "";

      if(cmdType == "EMERGENCY_STOP")
      {
         g_emergencyStopped = true;
         bool closeAll = (StringFind(json, "\"closeAll\":true", idKey) >= 0);
         if(closeAll) CloseAllEaPositions();
         ok = true;
      }
      else if(cmdType == "RESUME_BOT")
      {
         g_emergencyStopped = false;
         ok = true;
      }
      else if(cmdType == "CLOSE_ALL")
      {
         CloseAllEaPositions();
         ok = true;
      }
      else if(cmdType == "CLOSE_POSITION")
      {
         string ticketStr = ExtractJsonString(json, "\"ticket\":\"", idKey);
         ulong ticket = (ulong)StringToInteger(ticketStr);
         if(ticket > 0 && trade.PositionClose(ticket)) ok = true;
         else err = trade.ResultRetcodeDescription();
      }
      else if(cmdType == "OPEN_ORDER")
      {
         if(g_emergencyStopped)
         {
            err = "Blocked: Emergency STOP is active";
         }
         else if(CountEaOpenPositions() >= MathMin(10, InpMaxOpenTrades))
         {
            err = "Blocked: Max open trades cap reached";
         }
         else
         {
            string sym  = ExtractJsonString(json, "\"symbol\":\"", idKey);
            string side = ExtractJsonString(json, "\"side\":\"", idKey);
            double lot  = ExtractJsonDouble(json, "\"lot\":", idKey);
            double sl   = ExtractJsonDouble(json, "\"sl\":", idKey);
            double tp   = ExtractJsonDouble(json, "\"tp\":", idKey);

            double spread = (double)SymbolInfoInteger(sym, SYMBOL_SPREAD);
            if(spread > InpMaxSpreadPts)
            {
               err = StringFormat("Spread filter triggered: %.1f > %.1f", spread, InpMaxSpreadPts);
            }
            else if(SymbolSelect(sym, true))
            {
               int digits = (int)SymbolInfoInteger(sym, SYMBOL_DIGITS);
               if(side == "BUY")
                  ok = trade.Buy(lot, sym, 0, NormalizeDouble(sl, digits), NormalizeDouble(tp, digits), "AnwarAI");
               else if(side == "SELL")
                  ok = trade.Sell(lot, sym, 0, NormalizeDouble(sl, digits), NormalizeDouble(tp, digits), "AnwarAI");

               if(!ok) err = trade.ResultRetcodeDescription();
            }
            else err = "Symbol unavailable in MarketWatch";
         }
      }

      AckCommand(cmdId, ok, err);
      searchPos = idKey + 10;
   }
}

void CloseAllEaPositions()
{
   for(int i = PositionsTotal() - 1; i >= 0; i--)
   {
      ulong ticket = PositionGetTicket(i);
      if(PositionSelectByTicket(ticket) && PositionGetInteger(POSITION_MAGIC) == InpMagicNumber)
         trade.PositionClose(ticket);
   }
}

int CountEaOpenPositions()
{
   int count = 0;
   for(int i = 0; i < PositionsTotal(); i++)
   {
      ulong ticket = PositionGetTicket(i);
      if(PositionSelectByTicket(ticket) && PositionGetInteger(POSITION_MAGIC) == InpMagicNumber)
         count++;
   }
   return count;
}

void AckCommand(long cmdId, bool ok, string errMsg)
{
   string ackJson = StringFormat(
      "{\"commandId\":%I64d,\"success\":%s,\"errorMessage\":\"%s\"}",
      cmdId,
      ok ? "true" : "false",
      errMsg
   );
   string resp = "";
   HttpPost("/api/mt5/ack", ackJson, resp);
}

void SyncClosedDealsHistory()
{
   datetime fromTime = TimeCurrent() - 86400 * 3;
   if(!HistorySelect(fromTime, TimeCurrent())) return;

   string dealsJson = "[";
   int count = 0;
   int total = HistoryDealsTotal();
   for(int i = MathMax(0, total - 25); i < total; i++)
   {
      ulong dealTicket = HistoryDealGetTicket(i);
      if(HistoryDealGetInteger(dealTicket, DEAL_MAGIC) != InpMagicNumber) continue;
      if(HistoryDealGetInteger(dealTicket, DEAL_ENTRY) != DEAL_ENTRY_OUT) continue;

      string sym   = HistoryDealGetString(dealTicket, DEAL_SYMBOL);
      long   type  = HistoryDealGetInteger(dealTicket, DEAL_TYPE);
      double vol   = HistoryDealGetDouble(dealTicket, DEAL_VOLUME);
      double price = HistoryDealGetDouble(dealTicket, DEAL_PRICE);
      double prof  = HistoryDealGetDouble(dealTicket, DEAL_PROFIT);
      long   tmMs  = (long)HistoryDealGetInteger(dealTicket, DEAL_TIME) * 1000;

      if(count > 0) dealsJson += ",";
      dealsJson += StringFormat(
         "{\"ticket\":\"MT5-%I64u\",\"symbol\":\"%s\",\"side\":\"%s\",\"lotSize\":%.2f,\"exitPrice\":%.5f,\"profitUsd\":%.2f,\"closedAt\":%I64d}",
         dealTicket, sym, (type == DEAL_TYPE_SELL ? "BUY" : "SELL"), vol, price, prof, tmMs
      );
      count++;
   }
   dealsJson += "]";

   if(count > 0)
   {
      string resp = "";
      HttpPost("/api/mt5/sync-history", "{\"deals\":" + dealsJson + "}", resp);
   }
}

int HttpPost(string path, string payload, string &responseOut)
{
   char post[];
   char result[];
   string headers = "Content-Type: application/json\r\nX-MT5-API-Key: " + InpMt5ApiKey + "\r\n";
   StringToCharArray(payload, post, 0, WHOLE_ARRAY, CP_UTF8);
   ArrayResize(post, ArraySize(post) - 1);

   string resultHeaders = "";
   int code = WebRequest("POST", InpBackendUrl + path, headers, 5000, post, result, resultHeaders);
   if(code > 0)
      responseOut = CharArrayToString(result, 0, WHOLE_ARRAY, CP_UTF8);
   return code;
}

string ExtractJsonString(string src, string keyPrefix, int startFrom)
{
   int pos = StringFind(src, keyPrefix, startFrom);
   if(pos < 0) return "";
   int valStart = pos + StringLen(keyPrefix);
   int valEnd = StringFind(src, "\"", valStart);
   if(valEnd < 0) return "";
   return StringSubstr(src, valStart, valEnd - valStart);
}

double ExtractJsonDouble(string src, string keyPrefix, int startFrom)
{
   int pos = StringFind(src, keyPrefix, startFrom);
   if(pos < 0) return 0.0;
   int valStart = pos + StringLen(keyPrefix);
   int comma = StringFind(src, ",", valStart);
   int brace = StringFind(src, "}", valStart);
   int valEnd = (comma > 0 && comma < brace) ? comma : brace;
   if(valEnd < 0) return 0.0;
   return StringToDouble(StringSubstr(src, valStart, valEnd - valStart));
}
//+------------------------------------------------------------------+
