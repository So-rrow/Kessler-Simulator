import { runCenturyProjection, REFERENCE_POPULATION } from "./forecast.js";

const fmt = (n) => new Intl.NumberFormat("ru-RU",{maximumFractionDigits:0}).format(Math.round(n));
const COLORS = {current:"#61d9d4",negative:"#ff7d78",optimistic:"#9bc5ff"};
let results = [];
let metric = "large";

function drawChart() {
  const canvas=document.querySelector("#forecastChart");
  if(!canvas||!results.length)return;
  const rect=canvas.getBoundingClientRect(),dpr=Math.min(devicePixelRatio||1,2);
  const width=Math.max(300,rect.width),height=300;
  canvas.width=width*dpr;canvas.height=height*dpr;
  const ctx=canvas.getContext("2d");ctx.setTransform(dpr,0,0,dpr,0,0);
  ctx.clearRect(0,0,width,height);
  const pad={l:66,r:18,t:18,b:34},pw=width-pad.l-pad.r,ph=height-pad.t-pad.b;
  const enabled=[...document.querySelectorAll("[data-scenario]:checked")].map(x=>x.value);
  const visible=results.filter(s=>enabled.includes(s.id));
  const values=visible.flatMap(s=>s.series.map(p=>p[metric]));
  const min=Math.max(1,Math.min(...values)),max=Math.max(...values);
  const logMin=Math.log10(min),logMax=Math.log10(max);
  const y=(v)=>pad.t+ph-(Math.log10(Math.max(1,v))-logMin)/(Math.max(.0001,logMax-logMin))*ph;
  ctx.font="10px Manrope, sans-serif";ctx.fillStyle="#8296b4";ctx.strokeStyle="#263650";ctx.lineWidth=1;
  for(let i=0;i<=4;i++){
    const yy=pad.t+ph*i/4;ctx.beginPath();ctx.moveTo(pad.l,yy);ctx.lineTo(width-pad.r,yy);ctx.stroke();
    const val=Math.pow(10,logMax-(logMax-logMin)*i/4);
    ctx.fillText(fmt(val),5,yy+3);
  }
  for(let year=0;year<=100;year+=25){
    const xx=pad.l+pw*year/100;ctx.fillText(String(year),xx-7,height-10);
  }
  visible.forEach(s=>{
    ctx.beginPath();
    s.series.forEach((p,i)=>{
      const xx=pad.l+pw*p.year/100,yy=y(p[metric]);
      if(i===0)ctx.moveTo(xx,yy);else ctx.lineTo(xx,yy);
    });
    ctx.strokeStyle=COLORS[s.id];ctx.lineWidth=2.5;ctx.lineJoin="round";ctx.stroke();
  });
  document.querySelector("#forecastChartLegend").innerHTML=visible.map(s=>'<span><i style="background:'+COLORS[s.id]+'"></i>'+s.name+'</span>').join("");
}

function renderTable() {
  const body=document.querySelector("#forecastTableBody");body.replaceChildren();
  const years=[0,10,25,50,75,100];
  results.forEach(s=>{
    years.forEach(year=>{
      const p=s.series[year],tr=document.createElement("tr");
      const vals=[s.name,year,fmt(p.active),fmt(p.large),fmt(p.medium),fmt(p.small)];
      vals.forEach(v=>{const td=document.createElement("td");td.textContent=v;tr.appendChild(td);});
      body.appendChild(tr);
    });
  });
}
function renderAssumptions() {
  const target=document.querySelector("#forecastAssumptions");target.replaceChildren();
  results.forEach(s=>{
    const a=s.assumptions,card=document.createElement("article");card.className="assumption-card";
    const title=document.createElement("h3");title.textContent=s.name;card.appendChild(title);
    const text=document.createElement("p");text.textContent=s.description;card.appendChild(text);
    const list=document.createElement("dl");
    [["Рост спутников в год", (a.annualFleetGrowth*100).toFixed(1)+"%"],["Успешное завершение миссии",(a.disposalSuccess*100).toFixed(0)+"%"],["Множитель столкновений",a.collisionMultiplier.toFixed(2)],["Удаление крупных объектов",(a.activeRemoval*100).toFixed(3)+"% / год"]].forEach(([k,v])=>{
      const dt=document.createElement("dt");dt.textContent=k;const dd=document.createElement("dd");dd.textContent=v;list.append(dt,dd);
    });
    card.appendChild(list);target.appendChild(card);
  });
}
export function initForecast() {
  const button=document.querySelector("#runForecastButton");
  if(button.dataset.bound)return;button.dataset.bound="1";
  button.addEventListener("click",()=>{
    const active=Number(document.querySelector("#realActive").dataset.value)||REFERENCE_POPULATION.large*0+11300;
    button.disabled=true;button.textContent="РАСЧЁТ 300 СЕРИЙ…";
    window.setTimeout(()=>{
      results=runCenturyProjection({activePayloads:active,years:100,runs:100,seed:20261226});
      renderTable();renderAssumptions();drawChart();
      document.querySelector("#forecastStatus").textContent="Готово: 100 лет · 100 повторов на сценарий · диапазон 10–90%";
      button.disabled=false;button.textContent="Пересчитать 100-летние сценарии";
    },30);
  });
  document.querySelectorAll("[data-scenario],#forecastMetric").forEach(el=>el.addEventListener("change",()=>{
    if(el.id==="forecastMetric")metric=el.value;
    drawChart();
  }));
  window.addEventListener("resize",drawChart);
  button.click();
}
