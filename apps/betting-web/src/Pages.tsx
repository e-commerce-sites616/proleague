import{useEffect,useState}from'react';
type R=Record<string,any>;
type Get=(path:string,token?:string,init?:RequestInit)=>Promise<any>;
export type View='matches'|'bets'|'rewards'|'leaders'|'profile';
const TABS:[View,string,string][]=[['matches','Matches','M12 3a9 9 0 1 0 0 18a9 9 0 0 0 0-18m0 5l4 3-2 5h-4l-2-5z'],['bets','My bets','M6 3h12v18l-3-2-3 2-3-2-3 2zM9 8h6M9 12h6'],['rewards','Rewards','M4 10h16v11H4zM3 7h18v3H3zM12 7v14M12 7C9 2 5 5 8 7m4 0c3-5 7-2 4 0'],['leaders','Leaders','M5 21v-8h4v8M10 21V5h4v16M15 21v-11h4v11'],['profile','Profile','M12 4a4 4 0 1 0 0 8a4 4 0 0 0 0-8M4 21c1-9 15-9 16 0']];
export function BottomNav({view,go,pending}:{view:View,go:(v:View)=>void,pending:number}){return <nav className="tabbar">{TABS.map(([k,l,d])=><button key={k} aria-current={view===k?'page':undefined} onClick={()=>{go(k);scrollTo(0,0);}}><svg viewBox="0 0 24 24" aria-hidden="true"><path d={d}/></svg><span>{l}</span>{k==='bets'&&pending>0&&<em>{pending}</em>}</button>)}</nav>;}
export function Stats({history}:{history:R[]}){
 const won=history.filter(h=>h.status==='won'),settled=won.length+history.filter(h=>h.status==='lost').length;
 const pays=(h:R)=>Number(h.potential_payout??Math.floor(h.stake*h.decimal_odds));
 return <div className="stat-tiles">{[['In play',history.filter(h=>h.status==='pending').reduce((n,h)=>n+Number(h.stake),0)],['Win rate',settled?`${Math.round(won.length/settled*100)}%`:'–'],['Biggest win',won.length?Math.max(...won.map(pays)):'–'],['Bets placed',history.filter(h=>h.status!=='cancelled').length]].map(([k,v])=><div key={k}><b>{v}</b><span>{k}</span></div>)}</div>;
}
export function Leaders({get,me}:{get:Get,me:string}){
 const[list,setList]=useState<R[]|null>(null);
 useEffect(()=>{get('/api/leaderboard').then(setList).catch(()=>setList([]));},[]);
 return <section className="page"><h2>Leaderboard</h2>{!list?<p>Loading…</p>:!list.length?<p>No players yet.</p>:<><div className="podium">{[1,0,2].filter(i=>list[i]).map(i=><div key={i} className={`p${i}`}><i>{i+1}</i><b>{list[i].display_name}</b><span>{Number(list[i].play_balance).toLocaleString()}</span></div>)}</div>{list.slice(3).map((p,i)=><p className={`rank ${p.display_name===me?'me':''}`} key={i}><i>{i+4}</i><span>{p.display_name}</span><b>{Number(p.play_balance).toLocaleString()}</b></p>)}</>}</section>;
}
export function Profile({name,balance,history,token}:{name:string,balance:number,history:R[],token:string}){
 const[msg,setMsg]=useState('');
 const leave=()=>{if(!confirm('Sign out? You need your account key to get back in.'))return;localStorage.removeItem('league-account-token');location.reload();};
 return <section className="page"><div className="avatar">{name.slice(0,2).toUpperCase()}</div><h2>{name}</h2><p>{balance.toLocaleString()} play coins</p><Stats history={history}/>
  <h3>Account key</h3><p>Use this key to sign in on another phone. Anyone who has it can use your account, so keep it private.</p>
  <button onClick={()=>void navigator.clipboard.writeText(token).then(()=>setMsg('Key copied'),()=>setMsg('Couldn’t copy the key'))}>Copy account key</button><button onClick={leave}>Sign out</button>{msg&&<p role="status">{msg}</p>}</section>;
}
export function KeySignIn({get}:{get:Get}){
 const[key,setKey]=useState(''),[msg,setMsg]=useState('');
 const enter=async()=>{try{await get('/api/account/me',key.trim());localStorage.setItem('league-account-token',key.trim());location.reload();}catch(e:any){setMsg(e.message);}};
 return <div className="key-in"><p>Already playing? Paste your account key.</p><input aria-label="Account key" value={key} onChange={e=>setKey(e.target.value)}/><button disabled={!key.trim()} onClick={()=>void enter()}>Sign in</button>{msg&&<p role="status">{msg}</p>}</div>;
}
