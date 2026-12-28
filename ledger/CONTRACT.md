# Ruler Ledger gateway /api contract
All responses JSON (no envelope). Errors {error:string,code:string}. All amounts integer pence; all dates YYYY-MM-DD (UK civil time), months YYYY-MM, positive outlays. All requests require Authorization: Bearer APP_TOKEN except public GET /healthz -> {ok:true,demo:boolean}, and the 3 separate proposal/confirm routes at bottom.

GET routes (prefix /api):
- /bootstrap -> {today,demo,accounts:Account[],categories:Category[],merchants:{name,categoryId,accountId}[],inboxCount}
- /overview?month= -> {month,spent,budget,left,reserved,safeToday,daysLeft,pace,income,billsPaid,billsDue,saved,goal,previous,streaks:{noTakeaway,underSafe},categories:Category[],accounts:Account[],inboxCount,recapMonth}. Positive pace = over pace. left already subtracts reserved (fixed excluded; reserves pending everyday expenses). saved projected after outstanding costs, goal in pence.
- /transactions?month=&q=&accountId=&categoryId=&offset=0&limit=50&kind=&from=&to= and /search with same params -> {rows:Row[],total,count,previous,offset,limit}. No month = all available transactions by default; search defaults to current month, previous compares prior month same days. total = net expenses excluding transfers/income. Limit max 200. kind can also be pending.
- /transactions/:id -> Row
- /budgets?month= -> {month,categories:Category[]}
- /categories/:id?month= -> {category:Category,merchants:{name,amount}[],methods:{name,amount}[],history:{month,amount}[],rows:Row[]}
- /reports?period=week|month|year&date=YYYY-MM-DD -> {start,end,previousStart,previousEnd,lastYearStart,lastYearEnd,total,reserved,previous,lastYear,series:{date,amount,previous,lastYear}[],movers:{name,id,amount,previous,delta}[],categories:Category[]}. Series values per day (per month for years), not cumulative. Everyday only. reserved counts pending expenses within the report dates. Omit date for automatic period.
- /income?month= -> {income,saved,goal,nextPayday:string|null,rows:Row[]}
- /bills?month= -> {paid,due,items:Bill[]}
- /subscriptions -> {monthly,yearly,items:Bill[]}
- /accounts -> {accounts:Account[]}
- /inbox -> {items:Row[]}
- /recap?month= -> {month,spent,income,saved,billsPaid,savingsRate,merchants:{name,amount}[],movers:{id,name,amount,previous,delta}[]}. Default previous completed month. Rate in %.
- /drafts -> {items:Draft[]}

Account {id,name,balance,gift:boolean,cash:boolean}
Category {id,name,group,fixed:boolean,income:boolean,budget,spent,left,pace}
Bill {id,name,amount,date,account,categoryId,status:'Paid'|'Due'|'Over',monthly,yearly,note}
Row {id,date,merchant,amount,kind:'expense'|'income'|'transfer',accountId,account,categoryId,category,toAccountId?,toAccount?,note,source,curve:boolean,undone:boolean,canUndo:boolean,pending:boolean}
Draft {kind,amount,accountId,toAccountId?,categoryId?,merchant,date,note?,curve?}. For transfers use different accountId and toAccountId, categoryId omitted. For income, income category mandatory. Use merchant text even for transfers.
POST routes (prefix /api):
- /propose Draft -> {proposalId,preview:string,duplicate:boolean,draft:Draft}; previews don't mutate Actual. 
- /commit {proposalId,allowDuplicate?:boolean} -> {row:Row}. Use SAME proposalId to retry. 
- /undo {id} and /edit {id,note?,categoryId?} -> {row:Row}.
- /inbox/:id/confirm {categoryId?,allowDuplicate?:boolean} -> {row:Row}; confirms inbox preview, can override category. Alternatively send {matchExisting:true} only to link a pending capture to a single exact existing booking without changing Actual. External proposals require the separate confirmation role.
- /rules {merchant,categoryId} -> {ok:true}
- /drafts Draft -> {id}; /drafts/:id/resume {} or edited Draft -> fresh proposal as for /propose. Edits invalidate the old preview. Booking retires the draft. Drafts have id in GET response, deduped by contents. 
- /capture Draft -> {id}, saved pending as source applepay.
Only PROPOSAL_TOKEN: POST /api/proposal/propose Draft -> {proposalId,preview}, GET /api/proposal/summary -> {spent,budget,left,safeToday}. Only CONFIRM_TOKEN: POST /api/confirm {proposalId,allowDuplicate?} -> {ok:true}.
