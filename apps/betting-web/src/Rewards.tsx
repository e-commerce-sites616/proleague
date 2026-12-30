import{useEffect,useState}from'react';
type Get=(path:string,token?:string,init?:RequestInit)=>Promise<any>;
export default function Rewards({get,token,onChange}:{get:Get,token:string,onChange:()=>void}){
 const[s,setS]=useState<any>(null),[code,setCode]=useState(''),[msg,setMsg]=useState(''),[busy,setBusy]=useState(false),[board,setBoard]=useState<any[]>([]);
 const loadBoard=()=>get('/api/leaderboard').then(setBoard).catch(()=>{});
 const load=()=>get('/api/account/rewards',token).then((r:any)=>{setS(r);if(r.bonus){setMsg(`Win streak bonus: ${r.bonus} coins`);onChange();}}).catch((e:any)=>setMsg(e.message));
 useEffect(()=>{void load();void loadBoard();},[token]);
 const claim=async(kind:string)=>{setBusy(true);try{const r=await get(`/api/account/rewards/${kind}`,token,{method:'POST',body:JSON.stringify({code})});setMsg(`You got ${r.amount} coins`);setCode('');await load();await loadBoard();onChange();}catch(e:any){setMsg(e.message);}finally{setBusy(false);}};
<<<<<<< HEAD
 return <details className="rewards"><summary>Rewards{s?.streak?` (${s.streak}-day streak)`:''}</summary>
  <button disabled={busy||!s||s.daily!=null} onClick={()=>void claim('daily')}>{s?.daily!=null?`Claimed ${s.daily} today`:`Claim ${s?.next??''} coins`}</button>
  <button disabled={busy||!s||s.spin!=null} onClick={()=>void claim('spin')}>{s?.spin!=null?`Won ${s.spin} today`:'Daily spin'}</button>
  <input aria-label="Promo code" placeholder="Promo code" value={code} onChange={e=>setCode(e.target.value)}/><button disabled={busy||!code.trim()} onClick={()=>void claim('promo')}>Redeem</button>
  {msg&&<p role="status">{msg}</p>}<p>Win streak: {s?.run??0} of 3 towards a 150 coin bonus</p><h4>Leaderboard</h4><ol>{board.map((b,i)=><li key={i}>{b.display_name}: {Number(b.play_balance).toLocaleString()} coins</li>)}</ol></details>;
=======
 return <details className="rewards" open><summary>Rewards{s?.streak?` (${s.streak}-day streak)`:''}</summary>
  <button disabled={busy||!s||s.daily!=null} onClick={()=>void claim('daily')}>{s?.daily!=null?`Claimed ${s.daily} today`:`Claim ${s?.next??''} coins`}</button>
  <button disabled={busy||!s||s.spin!=null} onClick={()=>void claim('spin')}>{s?.spin!=null?`Won ${s.spin} today`:'Daily spin'}</button>
  <input aria-label="Promo code" placeholder="Promo code" value={code} onChange={e=>setCode(e.target.value)}/><button disabled={busy||!code.trim()} onClick={()=>void claim('promo')}>Redeem</button>
  {msg&&<p role="status">{msg}</p>}<div className="days">{[1,2,3,4,5,6,7].map(d=><span key={d} className={s?.streak&&d<=(s.streak-1)%7+1?'got':''}>Day {d}</span>)}</div><p>Win streak: {s?.run??0} of 3 towards a 150 coin bonus</p><h4>Leaderboard</h4><ol>{board.map((b,i)=><li key={i}>{b.display_name}: {Number(b.play_balance).toLocaleString()} coins</li>)}</ol></details>;
>>>>>>> 796fcd7 (Add booking and rewards features)
}
