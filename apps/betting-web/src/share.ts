export async function shareImage(b:any,name:string){
 const c=Object.assign(document.createElement('canvas'),{width:1080,height:1080}),g=c.getContext('2d')!;
 const write=(t:string,y:number,size:number,color:string)=>{g.fillStyle=color;g.font=`800 ${size}px "Barlow Condensed", sans-serif`;g.fillText(t,540,y,960);};
 g.textAlign='center';g.fillStyle='#090d16';g.fillRect(0,0,1080,1080);
 const odds=Number(b.combined_odds??b.decimal_odds),pays=Number(b.potential_payout??Math.floor(Number(b.stake)*odds));
 write('REAPERS BET',140,90,'#d9ff4a');write(b.status==='won'?`WON ${pays.toLocaleString()} COINS`:b.status==='pending'?'MY BET':String(b.status).toUpperCase(),280,70,'#fff');
 const legs:any[]=b.legs?.length?b.legs:[b];
 legs.slice(0,10).forEach((l,i)=>write(`${l.home_team} v ${l.away_team}: ${String(l.selection).replace(/_/g,' ')} @ ${Number(l.decimal_odds).toFixed(2)}`,390+i*52,34,'#c9d4e3'));
 write(`${b.stake} coins at ${odds.toFixed(2)}`,960,52,'#f0c46a');write(name,1040,44,'#fff');
 const blob=await new Promise<Blob|null>(r=>c.toBlob(r));if(!blob)return;const file=new File([blob],'reapers-bet.png',{type:'image/png'});
 if(navigator.canShare?.({files:[file]})){await navigator.share({files:[file]}).catch(()=>{});return;}
 const a=Object.assign(document.createElement('a'),{href:URL.createObjectURL(blob),download:file.name});a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000);
}
