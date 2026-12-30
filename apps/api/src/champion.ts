export async function recalculateChampionMarket(db:any){
 const teams=(await db.query('select id from teams order by id')).rows;
 if(!teams.length)return [];
 const fixtures=(await db.query("select home_team_id,away_team_id,home_goals,away_goals,status,coalesce(completed_at,kickoff_at) played_at from fixtures order by coalesce(completed_at,kickoff_at),id")).rows;
 const rows=new Map<string,{points:number,gd:number,played:number,remaining:number,strength:number}>();
 for(const t of teams)rows.set(t.id,{points:0,gd:0,played:0,remaining:0,strength:1000});
 for(const f of fixtures){const h=rows.get(f.home_team_id),a=rows.get(f.away_team_id);if(!h||!a)continue;if(f.status==='completed'){
   const hg=Number(f.home_goals??0),ag=Number(f.away_goals??0),score=hg>ag?1:hg<ag?0:.5,expect=1/(1+10**((a.strength-h.strength)/400)),change=24*(score-expect);h.strength+=change;a.strength-=change;h.played++;a.played++;h.gd+=hg-ag;a.gd+=ag-hg;if(hg>ag)h.points+=3;else if(hg<ag)a.points+=3;else{h.points++;a.points++;}
  }else if(f.status!=='cancelled'){h.remaining++;a.remaining++;}}
 const leader=Math.max(...[...rows.values()].map(x=>x.points)),average=[...rows.values()].reduce((n,x)=>n+x.strength,0)/rows.size;
 const evaluated=[...rows].map(([id,x])=>({id,...x,eliminated:x.points+3*x.remaining<leader,rating:x.points+.15*x.gd+x.remaining*1.5*(x.strength/(average||1000))}));
 const active=evaluated.filter(x=>!x.eliminated),max=Math.max(...active.map(x=>x.rating)),weights=active.map(x=>Math.exp((x.rating-max)/2.5)),total=weights.reduce((a,b)=>a+b,0),probabilities=new Map(active.map((x,i)=>[x.id,weights[i]/total]));
 for(const x of evaluated){const probability=probabilities.get(x.id)??0,odds=x.eliminated?250:Math.max(1.05,Math.min(250,Math.round((1/(probability*1.09))*100)/100));await db.query('insert into champion_market(team_id,odds,probability,eliminated) values($1,$2,$3,$4) on conflict(team_id) do update set odds=excluded.odds,probability=excluded.probability,eliminated=excluded.eliminated',[x.id,odds,probability,x.eliminated]);}
 return evaluated;
}
export function champion(app:any,pool:any,auth:any){
 app.get('/api/champion',async()=>{await recalculateChampionMarket(pool);return (await pool.query('select m.team_id,m.odds,m.probability,m.eliminated,t.name,t.crest_url,t.primary_color from champion_market m join teams t on t.id=m.team_id order by m.eliminated,m.odds,t.name')).rows;});
 app.get('/api/account/champion',{preHandler:auth},async(req:any)=>(await pool.query('select b.id,b.stake,b.odds,b.status,t.name from champion_bets b join teams t on t.id=b.team_id where b.account_id=$1 order by b.placed_at desc',[req.account.id])).rows);
 app.post('/api/account/champion',{preHandler:auth},async(req:any,reply:any)=>{const teamId=String(req.body?.teamId??''),stake=Number(req.body?.stake);if(!Number.isSafeInteger(stake)||stake<10)return reply.code(400).send({error:'Enter a whole stake of at least 10'});const c=await pool.connect();const fail=async(error:string)=>{await c.query('rollback');return reply.code(409).send({error});};
  try{await c.query('begin');const m=(await c.query('select odds,eliminated from champion_market where team_id::text=$1 for share',[teamId])).rows[0];if(!m||m.eliminated)return await fail('This team is eliminated from the champion market');
   const paid=await c.query('update accounts set play_balance=play_balance-$2 where id=$1 and play_balance>=$2',[req.account.id,stake]);if(!paid.rowCount)return await fail('Not enough coins');
   await c.query('insert into champion_bets(account_id,team_id,stake,odds) values($1,$2,$3,$4)',[req.account.id,teamId,stake,m.odds]);await c.query("insert into balance_ledger(account_id,amount,reason) values($1,$2,'champion_stake')",[req.account.id,-stake]);await c.query('commit');return{ok:true};
  }catch(e){await c.query('rollback');throw e;}finally{c.release();}});
}
