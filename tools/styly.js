// Vyplatí se hrát hokej? Bot hraje za člověka jedním stylem proti počítači a vypíše skóre, odkud padají góly, proč ztrácí puk a jak často se píská.
// Použití: node tools/styly.js <styl> [obtížnost 0–4] [seed] [zápasů]; styly: straight = rovně na branku, dodge = objíždí, klicka = objíždí s kličkou, combo = kombinuje a střílí z první, cpu = bez člověka.
// Jeden zápas trvá asi 20 s. Styl straight nesmí být lepší než combo.
const path=require('path'),[,,mode='straight',diff=2,seed=7,N=5]=process.argv,L=require(path.join(__dirname,'../tests/lib.js')),G=L.load(+seed);
const st={lx:0,ly:0,rx:0,ry:0},pr={},dev={st,connected:true,pressed:(k)=>{const v=pr[k];pr[k]=0;return !!v;}};
const C=()=>({v:0,n:0,g:0}),K=[{},{}],S={t:0,play:0,own:0,opp:0,free:0,poss:[],segs:[],lost:{},gf:0,ga:0,sf:0,sa:0,win:0,p:[[0,0],[0,0]],hold:[],pim:0},stops={};
const P=G.Game.prototype,wrap=(k,f)=>{const o=P[k];P[k]=function(...a){return f.call(this,o,a);};};
let me=null,why=null,lastCat=null,lastTeam=0;
wrap('whistle',function(o,a){stops[a[0]]=(stops[a[0]]||0)+1;return o.apply(this,a);});
for(const [k,w] of [['pokeResolve','hůl'],['hit','bodyček'],['collidePlayers','srážka'],['aiSkater','sevření'],['passTo','přihrávka'],['bankPass','přihrávka'],['dropPass','přihrávka'],['shoot','střela'],['whistle','písknutí'],['movePlayers','led'],['goalieMoveAll','brankář']]) if(P[k]) wrap(k,function(o,a){const b=this.puck.owner,r=o.apply(this,a);if(me&&b===me&&this.puck.owner!==b&&!why)why=w;return r;});
wrap('shoot',function(o,a){const pk=this.puck,p=a[0],T=this.teams.indexOf(p.team);if(pk.owner!==p)return o.apply(this,a);
 const hist=pk.history,prev=hist[hist.length-2],recv=p.gotT!=null&&this.time-p.gotT<1.3&&p.gotPass;
 const dn=Math.hypot(p.team.dir*89-p.x,p.y);const c=a[4]?'z první':this.rebAt&&this.time-this.rebAt<1.6?'dorážka':recv?'po přihrávce':(this.time-(p.dekeAt||-9)<.8?'po kličce':'sám')+(dn>38?' zdálky':'');
 const r=o.apply(this,a);if(pk.shot&&pk.shot.by===p){pk.shot.cat=c;pk.shot.T=T;(K[T][c]=K[T][c]||C()).v++;lastCat=c;lastTeam=T;}return r;});
wrap('save',function(o,a){const sh=this.puck.shot;if(sh&&sh.cat&&a[2])K[sh.T][sh.cat].n++;this.rebAt=this.time;return o.apply(this,a);});
wrap('gain',function(o,a){const p=a[0],pk=this.puck;p.gotT=this.time;p.gotPass=pk.wasPass&&pk.lastTouch&&pk.lastTouch.team===p.team;return o.apply(this,a);});
for(let n=0;n<+N;n++){const g=new G.Game({home:(n*3+(+seed))%24,away:(n*3+1+(+seed))%24,humans:mode==='cpu'?[]:[{dev,team:0,assist:0}],silent:true,periodLen:180,diff:+diff});g.sfx=()=>{};
let pt=null,ps=0,seg=0,cd=0,pa=null,hs=0,hp=null,sc=[0,0],hold=0,want=0;
for(let t=0;g.state!=='final'&&t<3000;t+=1/60){
 const h=g.humans[0],pk=g.puck,T=g.teams[0];st.x=false;st.lt=false;st.rt=true;
 if(h&&h.player){const p=h.player,s=T.dir;let wx=0,wy=0;cd-=1/60;
  if(g.state==='play'){
   const O=g.teams[1].skaters.filter(o=>o.downT<=0);
   if(pk.owner===p){hold+=1/60;const near=O.reduce((a,o)=>{const d=Math.hypot(o.x-p.x,o.y-p.y);return d<a.d?{d,o}:a;},{d:99,o:null}),dg=Math.hypot(s*89-p.x,p.y),u=s*p.x;
    if(p.winding){st.x=p.windT<.1;wx=s;wy=p.y>0?-.3:.3;}
    else{wx=s*89-p.x;wy=-p.y;const fr=near.o&&(near.o.x-p.x)*s>-2;
     if(mode!=='straight'&&near.d<14&&fr)wy+=(near.o.y>p.y?-1:1)*40;
     if(mode==='klicka'&&near.d<9&&fr&&cd<=0&&dg>14){pr.b=1;cd=.9;}
     if(mode==='combo'){
      if(u>30){wx=s*74-p.x;wy=(p.y>=0?16:-16)-p.y;if(near.d<9&&fr)wy+=(near.o.y>p.y?-1:1)*20;}
      if(cd<=0&&hold>.25){let b=null,bs=0;for(const q of T.skaters){if(q===p||q.downT>0||q.goBench)continue;const qu=s*q.x,d=Math.hypot(q.x-p.x,q.y-p.y),op=Math.min(...O.map(o=>Math.hypot(o.x-q.x,o.y-q.y))),lr=g.laneRisk(p,q);if(d<8||d>60||lr>.55)continue;
        const qn=Math.hypot(89-qu,q.y);let sc2=(1-lr)*2+Math.min(op,12)/6;if(u>28){sc2+=qu>45&&qn<32?3:0;sc2+=Math.abs(q.y-p.y)>10?1:-1;}else sc2+=(qu>u+5&&qu<24?1.6:qu<u-8?-2:0);
        if(sc2>bs){bs=sc2;b=q;}}
       if(b&&(u>28?bs>4.6:(near.d<12&&fr&&bs>2.6))){wx=b.x+b.vx*.25-p.x;wy=b.y+b.vy*.25-p.y;pr.a=1;cd=.35;want=u>28&&Math.hypot(s*89-b.x,b.y)<34?1:0;hold=0;}
      }
      if(dg<17&&cd<=0||(dg<30&&hold>2.2&&cd<=0)){pr.x=1;st.x=true;cd=.5;}
     }else if(dg<30&&cd<=0){pr.x=1;st.x=true;cd=.5;}}
   }else{hold=0;const q=pk.passTarget;
    if(!pk.owner&&q&&q.team===T){const d=Math.hypot(q.x-pk.x,q.y-pk.y),v=Math.hypot(pk.vx,pk.vy)||1;wx=s;wy=pk.y>0?-.5:.5;if(want&&d/v<.17){pr.x=1;want=0;}}
    else{want=0;const o=pk.owner||pk,tt=Math.min(.6,Math.hypot(o.x-p.x,o.y-p.y)/30);wx=o.x+(o.vx||0)*tt-p.x;wy=o.y+(o.vy||0)*tt-p.y;
     if(pk.owner&&pk.owner.team===T){wx=s*60-p.x;}else if(cd<=0){const d=Math.hypot(pk.x-p.x,pk.y-p.y);if(pk.owner&&d<5){pr.b=1;cd=.7;}else if(d>25){pr.a=1;cd=1;}}}}
  }else if(g.state==='faceoff'&&pk.drop&&h.foPress<0&&g.time-g.foDrop>.25)pr.a=1;
  const m=Math.hypot(wx,wy)||1;st.lx=-wy/m;st.ly=-wx/m;
 }
 me=h&&h.player&&pk.owner===h.player?h.player:null;why=null;const b0=me;g.update(1/60);if(b0&&pk.owner!==b0){S.lost[why||'?']=(S.lost[why||'?']||0)+1;S.hold.push(hs);hs=0;}else if(b0)hs+=1/60;me=null;
 S.t+=1/60;if(g.state==='periodEnd')g.nextPeriod();if(g.state==='replay')g.endReplay();
 for(let i=0;i<2;i++)if(g.teams[i].score>sc[i]){sc[i]=g.teams[i].score;const c=lastTeam===i&&lastCat||'jinak';(K[i][c]=K[i][c]||C()).g++;}
 if(g.state==='play'){S.play+=1/60;seg+=1/60;const ot=pk.owner&&pk.owner.team;if(ot===T)S.own+=1/60;else if(ot)S.opp+=1/60;else S.free+=1/60;
  if(pa&&(pk.owner||pk.held)){const i=pa.t===T?0:1;S.p[i][0]++;if(pk.owner&&pk.owner.team===pa.t&&pk.owner!==pa.p)S.p[i][1]++;pa=null;}if(!pk.owner&&!pa&&pk.passTarget&&pk.lastTouch&&!pk.lastTouch.isGoalie)pa={t:pk.lastTouch.team,p:pk.lastTouch};
  if(ot&&ot!==pt){if(pt)S.poss.push(ps);pt=ot;ps=0;}if(ot)ps+=1/60;
 }else{if(seg>0){S.segs.push(seg);seg=0;}pt=null;ps=0;pa=null;}
}
S.gf+=g.teams[0].score;S.ga+=g.teams[1].score;S.sf+=g.teams[0].shots;S.sa+=g.teams[1].shots;S.win+=g.teams[0].score>g.teams[1].score;}
const med=a=>a.sort((x,y)=>x-y)[a.length>>1]||0,f=x=>+x.toFixed(1),pc=(a,b)=>Math.round(100*a/(b||1))+'%',ob=(o,q)=>Object.entries(o).map(([k,v])=>k+' '+q(v)).join(', ');
console.log(`== ${mode} obt${diff} | výhry ${S.win}/${N} góly ${f(S.gf/N)}:${f(S.ga/N)} střely ${f(S.sf/N)}:${f(S.sa/N)} | úsek ${f(med(S.segs))} s, <10s ${pc(S.segs.filter(x=>x<10).length,S.segs.length)}, stání ${pc(S.t-S.play,S.t)} | držení týmu ${f(med(S.poss))} s, moje ${f(med(S.hold))} s, volný ${pc(S.free,S.play)} | přihrávky ${pc(S.p[0][1],S.p[0][0])} z ${f(S.p[0][0]/N)} : ${pc(S.p[1][1],S.p[1][0])} z ${f(S.p[1][0]/N)}
   ztráty: ${ob(S.lost,v=>f(v/N))} | píská: ${ob(stops,v=>f(v/N))}
   já (vystřeleno/góly/%): ${ob(K[0],v=>f(v.v/N)+'/'+f(v.g/N)+'/'+pc(v.g,v.v))}
   on: ${ob(K[1],v=>f(v.v/N)+'/'+f(v.g/N)+'/'+pc(v.g,v.v))}`);
