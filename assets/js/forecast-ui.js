import { runCenturyProjection, REFERENCE_POPULATION } from "./forecast.js";

const fmt=n=>new Intl.NumberFormat("ru-RU",{maximumFractionDigits:0}).format(Math.round(n));
const COLORS={current:"#61d9d4",negative:"#ff7d78",optimistic:"#9bc5ff"};
let results=[];
let metric="large";
const rgba=(hex,alpha)=>"rgba("+parseInt(hex.slice(1,3),16)+","+parseInt(hex.slice(3,5),16)+","+parseInt(hex.slice(5,7),16)+","+alpha+")";

function drawChart(){
  const canvas=document.querySelector("#forecastChart");
  if(!canvas||!results.length)return;
  const rect=canvas.getBoundingClientRect(),dpr=Math.min(devicePixelRatio||1,2),width=Math.max(300,rect.width),height=300;
  canvas.width=width*dpr;canvas.height=height*dpr;
  const ctx=canvas.getContext("2d");ctx.setTransform(dpr,0,0,dpr,0,0);ctx.clearRect(0,0,width,height);
  const pad={l:70,r:18,t:18,b:34},pw=width-pad.l-pad.r,ph=height-pad.t-pad.b;
  const enabled=[...document.querySelectorAll("[data-scenario]:checked")].map(x=>x.value);
  const visible=results.filter(s=>enabled.includes(s.id));
  if(!visible.length){document.querySelector("#forecastChartLegend").textContent="Выбери хотя бы один сценарий.";return;}
  const values=visible.flatMap(s=>s.series.flatMap(p=>[p[metric+"Low"],p[metric+"High"]]));
  const min=Math.max(1,Math.min(...values)),max=Math.max(...values),lo=Math.log10(min),hi=Math.log10(max);
  const y=v=>pad.t+ph-(Math.log10(Math.max(1,v))-lo)/Math.max(.0001,hi-lo)*ph;
  const x=year=>pad.l+pw*year/100;
  ctx.font="10px Manrope,sans-serif";ctx.fillStyle="#8296b4";ctx.strokeStyle="#263650";ctx.lineWidth=1;
  for(let i=0;i<=4;i++){
    const yy=pad.t+ph*i/4;ctx.beginPath();ctx.moveTo(pad.l,yy);ctx.lineTo(width-pad.r,yy);ctx.stroke();
    ctx.fillText(fmt(Math.pow(10,hi-(hi-lo)*i/4)),4,yy+3);
  }
  for(let year=0;year<=100;year+=25)ctx.fillText(String(year),x(year)-7,height-10);
  visible.forEach(s=>{
    ctx.beginPath();
    s.series.forEach((p,i)=>{const xx=x(p.year),yy=y(p[metric+"High"]);if(i===0)ctx.moveTo(xx,yy);else ctx.lineTo(xx,yy);});
    for(let i=s.series.length-1;i>=0;i--){const p=s.series[i];ctx.lineTo(x(p.year),y(p[metric+"Low"]));}
    ctx.closePath();ctx.fillStyle=rgba(COLORS[s.id],.13);ctx.fill();
    ctx.beginPath();s.series.forEach((p,i)=>{const xx=x(p.year),yy=y(p[metric]);if(i===0)ctx.moveTo(xx,yy);else ctx.lineTo(xx,yy);});
    ctx.strokeStyle=COLORS[s.id];ctx.lineWidth=2.5;ctx.lineJoin="round";ctx.stroke();
  });
  document.querySelector("#forecastChartLegend").innerHTML=visible.map(s=>'<span><i style="background:'+COLORS[s.id]+'"></i>'+s.name+' <small>медиана и диапазон 10–90%</small></span>').join("");
}
function rangeText(median,low,high){return fmt(median)+" ("+fmt(low)+"–"+fmt(high)+")";}
function renderTable(){
  const body=document.querySelector("#forecastTableBody");body.replaceChildren();
  [0,10,25,50,75,100].forEach(year=>results.forEach(s=>{
    const p=s.series[year],tr=document.createElement("tr");
    [s.name,year,rangeText(p.active,p.activeLow,p.activeHigh),rangeText(p.large,p.largeLow,p.largeHigh),rangeText(p.medium,p.mediumLow,p.mediumHigh),rangeText(p.small,p.smallLow,p.smallHigh)].forEach(v=>{const td=document.createElement("td");td.textContent=v;tr.appendChild(td);});
    body.appendChild(tr);
  }));
}
function renderAssumptions(){
  const target=document.querySelector("#forecastAssumptions");target.replaceChildren();
  results.forEach(s=>{
    const a=s.assumptions,card=document.createElement("article");card.className="assumption-card";
    const title=document.createElement("h3");title.textContent=s.name;card.appendChild(title);
    const description=document.createElement("p");description.textContent=s.description;card.appendChild(description);
    const dl=document.createElement("dl");
    [["Чистый рост активной группировки",(a.annualFleetGrowth*100).toFixed(1)+"%/год"],["Успешное завершение миссии",(a.disposalSuccess*100).toFixed(0)+"%"],["Множитель столкновений",a.collisionMultiplier.toFixed(2)],["Удаление крупных объектов",(a.largeObjectRemoval*100).toFixed(3)+"%/год"]].forEach(([k,v])=>{const dt=document.createElement("dt");dt.textContent=k;const dd=document.createElement("dd");dd.textContent=v;dl.append(dt,dd);});
    card.appendChild(dl);target.appendChild(card);
  });
}
export function initForecast(){
  const button=document.querySelector("#runForecastButton");if(button.dataset.bound)return;button.dataset.bound="1";
  button.addEventListener("click",()=>{
    const active=Number(document.querySelector("#realActive").dataset.value)||11300;
    button.disabled=true;button.textContent="РАСЧЁТ 300 СЕРИЙ…";
    window.setTimeout(()=>{
      results=runCenturyProjection({activePayloads:active,years:100,runs:100,seed:20261226});
      renderTable();renderAssumptions();drawChart();
      document.querySelector("#forecastStatus").textContent="Готово: 100 лет · 100 повторов на сценарий · медиана и диапазон 10–90%.";
      const exportButton=document.querySelector("#exportForecastButton");if(exportButton)exportButton.disabled=false;
      button.disabled=false;button.textContent="Пересчитать 100-летние сценарии";
    },30);
  });
  const exportButton=document.querySelector("#exportForecastButton");
  exportButton?.addEventListener("click",()=>{
    if(!results.length)return;
    const rows=[["Сценарий","Год","Активные спутники median","Активные спутники p10","Активные спутники p90","Объекты >10см median","Объекты >10см p10","Объекты >10см p90","Объекты 1-10см median","Объекты 1-10см p10","Объекты 1-10см p90","Объекты 1мм-1см median","Объекты 1мм-1см p10","Объекты 1мм-1см p90"]];
    results.forEach(s=>s.series.forEach(p=>rows.push([s.name,p.year,p.active,p.activeLow,p.activeHigh,p.large,p.largeLow,p.largeHigh,p.medium,p.mediumLow,p.mediumHigh,p.small,p.smallLow,p.smallHigh])));
    const csv=rows.map(row=>row.map(v=>\x27"\x27+String(v).replaceAll(\x27"\x27,\x27""\x27)+\x27"\x27).join(";")).join("\\r\\n");
    const blob=new Blob(["\\uFEFF",csv],{type:"text/csv;charset=utf-8"}),url=URL.createObjectURL(blob),link=document.createElement("a");
    link.href=url;link.download="kessler-century-scenarios.csv";link.click();window.setTimeout(()=>URL.revokeObjectURL(url),1000);
  });
  document.querySelectorAll("[data-scenario],#forecastMetric").forEach(el=>el.addEventListener("change",()=>{if(el.id==="forecastMetric")metric=el.value;drawChart();}));
  window.addEventListener("resize",drawChart);
  window.addEventListener("orbital-catalog-loaded",()=>{if(!results.length)button.click();},{once:true});
}
