import{useEffect,useState}from'react';
type Get=(path:string,token?:string,init?:RequestInit)=>Promise<any>;
export default function Champion({get,token,onChange}:{get:Get,token:string,onChange:()=>void}){
 const[market,setMarket]=useState<any[]>([]),[mine,setMine]=useState<any[]>([]),[pick,setPick]=useState(''),[stake,setStake]=useState(100),[msg,setMsg]=useState(''),[busy,setBusy]=useState(false);
 const load=()=>Promise.all([get('/api/champion'),get('/api/account/champion',token)]).then(([m,b])=>{setMarket(m);setMine(b);}).catch((e:any)=>setMsg(e.message));
 useEffect(()=>{void load();},[token]);
 const place=async()=>{setBusy(true);try{await get('/api/account/champion',token,{method:'POST',body:JSON.stringify({teamId:pick,stake})});setMsg('Champion bet placed');setPick('');await load();onChange();}catch(e:any){setMsg(e.message);}finally{setBusy(false);}};
 if(!market.length&&!mine.length)return null;
 return <details className="rewards"><summary>Tournament champion</summary>
  {market.map(m=><button key={m.team_id} aria-pressed={pick===m.team_id} onClick={()=>setPick(m.team_id)}>{m.name} {Number(m.odds).toFixed(2)}</button>)}
  {pick&&<div><input aria-label="Stake" type="number" min={10} value={stake} onChange={e=>setStake(Number(e.target.value))}/><button disabled={busy} onClick={()=>void place()}>Place champion bet</button></div>}
  {mine.map(b=><p key={b.id}>{b.name}: {b.stake} coins at {Number(b.odds).toFixed(2)} ({b.status})</p>)}
  {msg&&<p role="status">{msg}</p>}</details>;
}
