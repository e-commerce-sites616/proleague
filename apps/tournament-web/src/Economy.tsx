import{useEffect,useState}from'react';
type R=Record<string,any>;
export default function Economy({call}:{call:(p:string,method?:string,body?:any)=>Promise<any>}){
 const[d,setD]=useState<R>({promos:[],market:[],accounts:[]}),[f,setF]=useState<R>({}),[msg,setMsg]=useState('');
 const load=()=>call('/api/admin/economy').then(setD).catch((e:any)=>setMsg(e.message));
 useEffect(()=>{void load();},[]);
 const run=async(path:string,method:string,body?:any,ask?:string)=>{if(ask&&!confirm(ask))return;try{await call(path,method,body);setMsg('Saved');await load();}catch(e:any){setMsg(e.message);}};
 const inp=(k:string,label:string,type='text')=><label>{label}<input type={type} value={f[k]??''} onChange={e=>setF({...f,[k]:e.target.value})}/></label>;
 return <>{msg&&<p role="status">{msg}</p>}
  <section><h3>Promo codes</h3>{inp('code','Code')}{inp('amount','Coins','number')}{inp('uses','Number of players','number')}<button className="x-go" onClick={()=>void run('/api/admin/promos','POST',f)}>Save code</button>
   {d.promos.map((p:R)=><p key={p.code}>{p.code}: {p.amount} coins, used {p.uses} of {p.max_uses} <button onClick={()=>void run(`/api/admin/promos/${p.code}`,'DELETE',undefined,`Delete ${p.code}?`)}>Delete</button></p>)}</section>
  <section><h3>Champion market</h3><p>Set odds to open betting on a club. Clear the box and save to close it.</p>
   {d.market.map((t:R)=><label key={t.id}>{t.name}<input type="number" step="0.05" value={f[t.id]??t.odds??''} onChange={e=>setF({...f,[t.id]:e.target.value})}/><button onClick={()=>void run(`/api/admin/champion/${t.id}`,'PUT',{odds:f[t.id]??t.odds})}>Save odds</button><button onClick={()=>void run('/api/admin/champion/settle','POST',{slug:t.slug},`Declare ${t.name} champion? This pays winners, closes the market and cannot be undone.`)}>Declare champion</button></label>)}</section>
  <section><h3>Players</h3>{d.accounts.map((a:R)=><label key={a.id}>{a.username}: {a.play_balance} coins{a.is_suspended?' (suspended)':''}<input type="number" aria-label="Coins to add or remove" value={f[a.id]??''} onChange={e=>setF({...f,[a.id]:e.target.value})}/><button onClick={()=>void run(`/api/admin/accounts/${a.id}`,'POST',{coins:f[a.id]})}>Adjust coins</button><button onClick={()=>void run(`/api/admin/accounts/${a.id}`,'POST',{suspended:!a.is_suspended},`${a.is_suspended?'Restore':'Suspend'} ${a.username}?`)}>{a.is_suspended?'Restore':'Suspend'}</button></label>)}</section></>;
}
