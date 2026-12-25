import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { json2satrec, propagate, gstime } from "satellite-js";

const $ = (s) => document.querySelector(s);
const ER_KM = 6371;
const ER_SCENE = 2.15;
const DATA_URL = "./data/catalog.json";
const TEXTURE_URL = "https://assets.science.nasa.gov/content/dam/science/esd/eo/images/bmng/bmng-base/january/world.200401.3x5400x2700.jpg";
const fmt = (n) => new Intl.NumberFormat("ru-RU", { maximumFractionDigits: 0 }).format(Math.round(n));
const num = (v) => Number.isFinite(Number(v)) ? Number(v) : null;
const MU_EARTH = 398600.4418;
const addV = (a,b) => ({x:a.x+b.x,y:a.y+b.y,z:a.z+b.z});
const subV = (a,b) => ({x:a.x-b.x,y:a.y-b.y,z:a.z-b.z});
const mulV = (a,k) => ({x:a.x*k,y:a.y*k,z:a.z*k});
const normV = a => Math.hypot(a.x,a.y,a.z);
const unitV = a => mulV(a,1/(normV(a)||1));
function classifyOrbitalFate(state) {
  const r=normV(state.position),v2=state.velocity.x**2+state.velocity.y**2+state.velocity.z**2;
  const energy=v2/2-MU_EARTH/r;
  const h={x:state.position.y*state.velocity.z-state.position.z*state.velocity.y,y:state.position.z*state.velocity.x-state.position.x*state.velocity.z,z:state.position.x*state.velocity.y-state.position.y*state.velocity.x};
  const h2=h.x*h.x+h.y*h.y+h.z*h.z;
  if(energy>=0)return {kind:"escape",altitude:r-ER_KM,perigeeAltitude:null};
  const a=-MU_EARTH/(2*energy),e=Math.sqrt(Math.max(0,1+2*energy*h2/(MU_EARTH*MU_EARTH)));
  const perigeeAltitude=a*(1-e)-ER_KM,altitude=r-ER_KM;
  return {kind:perigeeAltitude<120?"reentry":"orbit",altitude,perigeeAltitude};
}
function integrateOrbitalState(initial, seconds) {
  const steps=Math.max(1,Math.ceil(Math.abs(seconds)/300)),dt=seconds/steps;
  let y=[initial.position.x,initial.position.y,initial.position.z,initial.velocity.x,initial.velocity.y,initial.velocity.z];
  const deriv=q=>{const r=Math.hypot(q[0],q[1],q[2]),f=-MU_EARTH/(r*r*r);return [q[3],q[4],q[5],q[0]*f,q[1]*f,q[2]*f];};
  const shifted=(a,b,k)=>a.map((v,i)=>v+b[i]*k);
  for(let i=0;i<steps;i++){
    const k1=deriv(y),k2=deriv(shifted(y,k1,dt/2)),k3=deriv(shifted(y,k2,dt/2)),k4=deriv(shifted(y,k3,dt));
    y=y.map((v,i)=>v+dt*(k1[i]+2*k2[i]+2*k3[i]+k4[i])/6);
  }
  return {position:{x:y[0],y:y[1],z:y[2]},velocity:{x:y[3],y:y[4],z:y[5]}};
}

function altitudeFromMeanMotion(omm) {
  const motion = num(omm.MEAN_MOTION);
  if (!motion || motion <= 0) return null;
  const n = motion * 2 * Math.PI / 86400;
  return Math.round(Math.cbrt(398600.4418 / (n*n)) - ER_KM);
}
function typeLabel(row) {
  return ({ PAY:"Спутник", "R/B":"Ступень ракеты", DEB:"Обломок", UNK:"Неизвестный тип" })[row?.OBJECT_TYPE] || "Спутник (тип не сопоставлен)";
}

export class RealOrbitApp {
  constructor() {
    this.container = $("#realScene");
    this.records = [];
    this.simulationTime = new Date();
    this.running = false;
    this.speed = 1;
    this.lastFrameTime = 0;
    this.positionAccumulator = 0;
    this.selectedRecord = null;
    this.targetRecord = null;
    this.selectedScenarioObject = null;
    this.targetScenarioObject = null;
    this.selectingTarget = false;
    this.scenarioObjects = [];
    this.eventCount = 0;
    this.fragmentTotal = 0;
    this.interventionActive = false;
    this.destroyedIds = new Set();
    this.bindLabControls();
    this.bindTimeControls();
    this.load();
  }
  bindTimeControls() {
    const play=$("#orbitPlayButton"), step=$("#orbitStepButton"), reset=$("#orbitResetButton"), speed=$("#orbitSpeed"), slider=$("#orbitTime");
    play.addEventListener("click",()=>{this.running=!this.running;play.textContent=this.running?"Ⅱ Пауза":"▶ Запустить время";});
    step.addEventListener("click",()=>{this.running=false;play.textContent="▶ Запустить время";this.setSimulationTime(new Date(this.simulationTime.getTime()+3600000));});
    reset.addEventListener("click",()=>{this.running=false;play.textContent="▶ Запустить время";this.setSimulationTime(new Date());});
    speed.addEventListener("change",()=>{this.speed=Number(speed.value)||1;});
    slider.addEventListener("input",()=>{this.running=false;play.textContent="▶ Запустить время";this.setSimulationTime(new Date(Date.now()+Number(slider.value)*3600000));});
    this.updateClock();
  }
  setSimulationTime(date) {
    const now=Date.now();
    this.simulationTime=new Date(Math.max(now,Math.min(now+720*3600000,date.getTime())));
    const hours=Math.max(0,Math.min(720,Math.round((this.simulationTime.getTime()-now)/3600000)));
    $("#orbitTime").value=String(hours);
    this.updateClock();
    if(this.records.length)this.updatePositions();
  }
  updateClock() {
    $("#orbitTimeLabel").textContent=this.simulationTime.toLocaleString("ru-RU",{day:"2-digit",month:"2-digit",hour:"2-digit",minute:"2-digit"});
  }
  async load() {
    try {
      const response = await fetch(DATA_URL, {cache:"no-store"});
      if (!response.ok) throw new Error("HTTP "+response.status);
      this.catalog = await response.json();
      if (this.catalog.schemaVersion !== 1 || !Array.isArray(this.catalog.omm)) throw new Error("Unsupported catalog schema");
      const byId = new Map(this.catalog.satcat.map(r=>[String(r.NORAD_CAT_ID),r]));
      this.records = this.catalog.omm.map(omm=>{
        let satrec;
        try { satrec=json2satrec(omm); } catch { return null; }
        if (!satrec || satrec.error !== 0) return null;
        const satcat=byId.get(String(omm.NORAD_CAT_ID));
        return {id:String(omm.NORAD_CAT_ID),name:omm.OBJECT_NAME||satcat?.OBJECT_NAME||"Без названия",objectId:omm.OBJECT_ID||"—",type:typeLabel(satcat),satcat,omm,satrec,altitude:altitudeFromMeanMotion(omm)};
      }).filter(Boolean);
      this.buildScene();
      this.updateDashboard();
      this.renderTable();
      $("#catalogUpdated").textContent=new Date(this.catalog.generatedAt).toLocaleString("ru-RU");
      $("#catalogState").textContent="КАТАЛОГ ЗАГРУЖЕН";
      $("#catalogState").classList.add("is-ready");
      $("#realLoading").hidden=true;
      this.updatePositions();
      this.animate();
      this.bindTimeControlsReady=true;
    } catch(error) {
      console.error("Orbital catalog unavailable:",error);
      $("#catalogState").textContent="НЕТ СНИМКА ДАННЫХ";
      $("#realLoading").textContent="Снимок каталога ещё не создан. GitHub Actions обновляет его ежедневно; после первого обновления перезагрузи страницу.";
      $("#realLoading").hidden=false;
    }
  }
  buildScene() {
    const c=this.container;
    this.scene=new THREE.Scene();
    this.scene.background=new THREE.Color(0x050a16);
    this.camera=new THREE.PerspectiveCamera(42,c.clientWidth/c.clientHeight,0.1,200);
    this.camera.position.set(0,5.5,11.5);
    this.renderer=new THREE.WebGLRenderer({antialias:true,alpha:false});
    this.renderer.setPixelRatio(Math.min(devicePixelRatio||1,2));
    this.renderer.setSize(c.clientWidth,c.clientHeight);
    this.renderer.outputColorSpace=THREE.SRGBColorSpace;
    c.appendChild(this.renderer.domElement);
    this.controls=new OrbitControls(this.camera,this.renderer.domElement);
    this.controls.enableDamping=true;
    this.controls.minDistance=4.7;
    this.controls.maxDistance=22;
    this.controls.autoRotate=true;
    this.controls.autoRotateSpeed=0.22;
    this.scene.add(new THREE.AmbientLight(0x8ca8cb,1.35));
    const sun=new THREE.DirectionalLight(0xffffff,2.2); sun.position.set(6,4,8); this.scene.add(sun);
    const material=new THREE.MeshStandardMaterial({color:0x164b76,roughness:0.95});
    this.earth=new THREE.Mesh(new THREE.SphereGeometry(ER_SCENE,72,72),material); this.scene.add(this.earth);
    new THREE.TextureLoader().load(TEXTURE_URL,texture=>{
      texture.colorSpace=THREE.SRGBColorSpace; this.earth.material.map=texture;
      this.earth.material.color.set(0xffffff); this.earth.material.needsUpdate=true;
    },undefined,error=>console.warn("NASA Earth texture unavailable; fallback globe retained.",error));
    this.scene.add(new THREE.Mesh(new THREE.SphereGeometry(ER_SCENE*1.035,64,64),new THREE.MeshBasicMaterial({color:0x318bd7,transparent:true,opacity:0.1,side:THREE.BackSide})));
    const starPos=[];
    for(let i=0;i<1300;i++){const r=15+Math.random()*30,t=Math.random()*Math.PI*2,p=Math.acos(2*Math.random()-1);starPos.push(r*Math.sin(p)*Math.cos(t),r*Math.cos(p),r*Math.sin(p)*Math.sin(t));}
    const sg=new THREE.BufferGeometry(); sg.setAttribute("position",new THREE.Float32BufferAttribute(starPos,3));
    this.scene.add(new THREE.Points(sg,new THREE.PointsMaterial({color:0xaac7e8,size:0.035,transparent:true,opacity:0.7})));
    const geometry=new THREE.BufferGeometry();
    this.positions=new Float32Array(this.records.length*3);
    const colors=new Float32Array(this.records.length*3);
    this.records.forEach((r,i)=>colors.set(r.type==="Спутник"?[0.30,0.92,0.88]:[1,0.62,0.34],i*3));
    geometry.setAttribute("position",new THREE.BufferAttribute(this.positions,3));
    geometry.setAttribute("color",new THREE.BufferAttribute(colors,3));
    this.points=new THREE.Points(geometry,new THREE.PointsMaterial({size:0.045,vertexColors:true,sizeAttenuation:true,transparent:true,opacity:0.94}));
    this.points.frustumCulled=false; this.scene.add(this.points);
    this.scenarioGeometry=new THREE.BufferGeometry();
    this.scenarioGeometry.setAttribute("position",new THREE.BufferAttribute(new Float32Array(0),3));
    this.scenarioPoints=new THREE.Points(this.scenarioGeometry,new THREE.PointsMaterial({color:0xffbd69,size:0.075,sizeAttenuation:true}));
    this.scenarioPoints.frustumCulled=false; this.scene.add(this.scenarioPoints);
    this.selectionMarker=new THREE.Mesh(new THREE.SphereGeometry(0.085,12,12),new THREE.MeshBasicMaterial({color:0x72f4d2,wireframe:true}));
    this.selectionMarker.visible=false; this.scene.add(this.selectionMarker);
    this.orbitLine=new THREE.Line(new THREE.BufferGeometry(),new THREE.LineBasicMaterial({color:0x72f4d2,transparent:true,opacity:0.72}));
    this.orbitLine.visible=false;this.scene.add(this.orbitLine);
    this.raycaster=new THREE.Raycaster(); this.pointer=new THREE.Vector2();
    c.addEventListener("click",e=>this.selectPointer(e));
    this.resizeObserver=new ResizeObserver(()=>this.resize()); this.resizeObserver.observe(c);
    this.positionTimer=window.setInterval(()=>this.updatePositions(),60000);
  }
  updateDashboard() {
    const c=this.catalog.counts;
    $("#realTotal").textContent=fmt(c.satcatRecords);
    $("#realPayloads").textContent=fmt(c.payloads);
    $("#realDebris").textContent=fmt(c.debris);
    $("#realRocketBodies").textContent=fmt(c.rocketBodies);
    $("#realActive").textContent=fmt(c.activePayloads);
    $("#realActive").dataset.value=String(c.activePayloads || 11300);
    $("#realElements").textContent=fmt(this.records.length);
    $("#realWithoutElements").textContent=fmt(Math.max(0,c.satcatRecords-this.records.length));
    $("#realCatalogNote").textContent="SATCAT: "+fmt(c.satcatRecords)+" записей на орбите · GP/OMM: "+fmt(this.records.length)+" объектов с элементами для SGP4 · без доступных элементов: "+fmt(Math.max(0,c.satcatRecords-this.records.length))+". Последние не получают вымышленные координаты и не выводятся на глобус.";

    window.dispatchEvent(new Event("orbital-catalog-loaded"));
  }
  getEciState(record,date=this.simulationTime) {
    if(record.simState){
      const seconds=(date-record.simEpoch)/1000;
      if(record.cacheState && seconds>=record.cacheSeconds && seconds-record.cacheSeconds<172800) record.cacheState=integrateOrbitalState(record.cacheState,seconds-record.cacheSeconds);
      else record.cacheState=integrateOrbitalState(record.simState,seconds);
      record.cacheSeconds=seconds;
      return record.cacheState;
    }
    const p=propagate(record.satrec,date);
    return p?.position&&p?.velocity?{position:p.position,velocity:p.velocity}:null;
  }
  getScenarioState(object,date=this.simulationTime) {
    const seconds=(date-object.epoch)/1000;
    if(object.cacheState && seconds>=object.cacheSeconds && seconds-object.cacheSeconds<172800) object.cacheState=integrateOrbitalState(object.cacheState,seconds-object.cacheSeconds);
    else object.cacheState=integrateOrbitalState(object.initialState,seconds);
    object.cacheSeconds=seconds;
    return object.cacheState;
  }
  toScenePosition(eci) {
    const s=ER_SCENE/ER_KM;
    return new THREE.Vector3(eci.x*s,eci.z*s,-eci.y*s);
  }
  updatePositions() {
    const now=this.simulationTime,gmst=gstime(now);
    this.earth.rotation.y=gmst;
    let valid=0;
    this.records.forEach((r,i)=>{
      const o=i*3;
      if(this.destroyedIds.has(r.id)){this.positions[o]=this.positions[o+1]=this.positions[o+2]=0;return;}
      const state=this.getEciState(r,now);
      if(!state?.position){this.positions[o]=this.positions[o+1]=this.positions[o+2]=0;return;}
      r.previousEciPosition=r.currentEciPosition||state.position;
      r.currentEciPosition={...state.position};
      const p=this.toScenePosition(state.position,gmst);
      this.positions[o]=p.x;this.positions[o+1]=p.y;this.positions[o+2]=p.z;valid++;
      if(r===this.selectedRecord){this.selectionMarker.position.copy(p);this.selectionMarker.visible=true;}
    });
    this.points.geometry.attributes.position.needsUpdate=true;
    this.points.geometry.computeBoundingSphere();
    const visible=[];
    const survivors=[];
    this.scenarioObjects.forEach(object=>{
      const nextState=this.getScenarioState(object,now);
      object.previousPosition=object.currentState?.position||object.previousPosition||nextState.position;
      object.currentState=nextState;
      object.fate=classifyOrbitalFate(nextState);
      const altitude=object.fate.altitude;
      if(object.fate.kind==="reentry"&&altitude<80){
        this.logEvent(object.name+" вошёл в плотные слои атмосферы и удалён из орбитальной модели.");
        if(object===this.selectedScenarioObject){this.selectedScenarioObject=null;this.selectionMarker.visible=false;this.orbitLine.visible=false;}
        return;
      }
      if(object.fate.kind==="escape"&&altitude>100000){
        this.logEvent(object.name+" покинул околоземную область по незамкнутой траектории.");
        if(object===this.selectedScenarioObject)this.selectedScenarioObject=null;
        return;
      }
      survivors.push(object);
      const p=this.toScenePosition(object.currentState.position,gmst);
      if(object===this.selectedScenarioObject){this.selectionMarker.position.copy(p);this.selectionMarker.visible=true;}
      visible.push(p.x,p.y,p.z);
    });
    this.scenarioObjects=survivors;
    this.scenarioGeometry.setAttribute("position",new THREE.BufferAttribute(new Float32Array(visible),3));
    this.scenarioGeometry.computeBoundingSphere();
    this.checkScenarioCollisions();
    if(this.selectedRecord&&!this.destroyedIds.has(this.selectedRecord.id))this.updateSelectedOrbit(this.selectedRecord,false);
    else if(this.selectedScenarioObject&&this.scenarioObjects.includes(this.selectedScenarioObject))this.updateSelectedOrbit(this.selectedScenarioObject,true);
    else if(this.selectedRecord||this.selectedScenarioObject){this.selectionMarker.visible=false;this.orbitLine.visible=false;}
    $("#realPositionCount").textContent=fmt(valid+this.scenarioObjects.length);
    $("#realPositionTime").textContent=now.toLocaleTimeString("ru-RU");
    this.updateLabCounters();
  }
  bindLabControls() {
    const el=id=>document.getElementById(id);
    const impulse=el("labImpulse"),speed=el("labAsteroidSpeed"),fragments=el("labFragmentCount");
    impulse.addEventListener("input",()=>{el("labImpulseValue").textContent=impulse.value+" м/с";});
    speed.addEventListener("input",()=>{el("labAsteroidSpeedValue").textContent=speed.value+" м/с";});
    fragments.addEventListener("input",()=>{el("labFragmentCountValue").textContent=fragments.value;});
    el("labPickTarget").addEventListener("click",()=>{
      this.selectingTarget=true;el("labPickTarget").textContent="Выбери вторую цель на глобусе или в каталоге";
      this.logEvent("Режим выбора второй цели включён.");
    });
    el("labApplyImpulse").addEventListener("click",()=>this.applySelectedImpulse(Number(impulse.value),el("labDirection").value));
    el("labSpawnAsteroid").addEventListener("click",()=>this.spawnAsteroid(Number(speed.value)));
    el("labCollide").addEventListener("click",()=>this.collideSelectedTargets());
    el("labReset").addEventListener("click",()=>this.resetScenario());
  }
  selectRecord(record) {
    if(this.selectingTarget){
      if(record===this.selectedRecord){this.logEvent("Вторая цель должна отличаться от основного объекта.");return;}
      this.targetRecord=record;this.targetScenarioObject=null;this.selectingTarget=false;
      document.getElementById("labPickTarget").textContent="＋ Выбрать вторую цель";
      document.getElementById("labTargetName").textContent=record.name;
      document.getElementById("labTargetMeta").textContent=record.type+" · NORAD "+record.id;
    } else {
      this.selectedRecord=record;this.selectedScenarioObject=null;this.showRecord(record);
      document.getElementById("labPrimaryName").textContent=record.name;
      document.getElementById("labPrimaryMeta").textContent=record.type+" · NORAD "+record.id;
      document.getElementById("labApplyImpulse").disabled=false;
      document.getElementById("labSpawnAsteroid").disabled=false;
      this.selectionMarker.visible=true;
      this.updateSelectedOrbit(record,false);
    }
    document.getElementById("labCollide").disabled=!((this.selectedRecord||this.selectedScenarioObject)&&(this.targetRecord||this.targetScenarioObject));
    const i=this.records.indexOf(record),a=this.points.geometry.attributes.position;
    if(i>=0){const target=new THREE.Vector3(a.getX(i),a.getY(i),a.getZ(i));this.controls.target.copy(target);this.camera.position.copy(target.clone().normalize().multiplyScalar(7.5));}
    this.updatePositions();
  }
  selectScenarioObject(object) {
    if(this.selectingTarget){
      if(object===this.selectedScenarioObject){this.logEvent("Вторая цель должна отличаться от основного объекта.");return;}
      this.targetScenarioObject=object;this.targetRecord=null;this.selectingTarget=false;
      document.getElementById("labPickTarget").textContent="＋ Выбрать вторую цель";
      document.getElementById("labTargetName").textContent=object.name;
      document.getElementById("labTargetMeta").textContent="Сценарный объект · "+object.kind;
    } else {
      this.selectedScenarioObject=object;this.selectedRecord=null;
      document.getElementById("labPrimaryName").textContent=object.name;
      document.getElementById("labPrimaryMeta").textContent="Сценарный объект · "+object.kind+" · "+({orbit:"на орбите",reentry:"сход с орбиты",escape:"уход из околоземной области"}[object.fate?.kind]||"движется");
      document.getElementById("labApplyImpulse").disabled=false;
      document.getElementById("labSpawnAsteroid").disabled=true;
      this.selectionMarker.visible=true;
      this.updateSelectedOrbit(object,true);
    }
    document.getElementById("labCollide").disabled=!((this.selectedRecord||this.selectedScenarioObject)&&(this.targetRecord||this.targetScenarioObject));
    const p=this.toScenePosition(object.currentState.position,gstime(this.simulationTime));
    this.controls.target.copy(p);this.camera.position.copy(p.clone().normalize().multiplyScalar(7.5));
    this.updatePositions();
  }
  updateSelectedOrbit(object,isScenario=false) {
    if(!object)return;
    const points=[],now=this.simulationTime;
    for(let i=0;i<=72;i++){
      const date=new Date(now.getTime()+i*120000);
      let state;
      if(isScenario){
        const base=this.getScenarioState(object,now);
        state=integrateOrbitalState(base,i*120);
      } else if(object.simState){
        const base=this.getEciState(object,now);
        state=integrateOrbitalState(base,i*120);
      } else {
        const p=propagate(object.satrec,date);
        if(p?.position)state={position:p.position};
      }
      if(state?.position)points.push(this.toScenePosition(state.position,gstime(date)));
    }
    this.orbitLine.geometry.dispose();
    this.orbitLine.geometry=new THREE.BufferGeometry().setFromPoints(points);
    this.orbitLine.visible=points.length>1;
  }
  applySelectedImpulse(mps,direction) {
    const r=this.selectedRecord,object=this.selectedScenarioObject;
    if(!r&&!object)return;
    this.interventionActive=true;
    const state=r?this.getEciState(r,this.simulationTime):this.getScenarioState(object,this.simulationTime);if(!state)return;
    const radial=unitV(state.position);
    const cross={x:state.position.y*state.velocity.z-state.position.z*state.velocity.y,y:state.position.z*state.velocity.x-state.position.x*state.velocity.z,z:state.position.x*state.velocity.y-state.position.y*state.velocity.x};
    const axis=direction==="radial"?radial:direction==="radial-in"?mulV(radial,-1):direction==="normal"?unitV(cross):direction==="normal-in"?mulV(unitV(cross),-1):direction==="retrograde"?mulV(unitV(state.velocity),-1):unitV(state.velocity);
    const changed={position:{...state.position},velocity:addV(state.velocity,mulV(axis,mps/1000))};
    if(r){r.simState=changed;r.simEpoch=new Date(this.simulationTime);r.cacheState=null;r.cacheSeconds=0;}
    else {object.initialState=changed;object.epoch=new Date(this.simulationTime);object.cacheState=null;object.cacheSeconds=0;object.currentState=changed;}
    this.logEvent("Изменена орбита "+(r?r.name:object.name)+": импульс "+mps+" м/с ("+({along:"по движению",retrograde:"против движения",radial:"от Земли","radial-in":"к Земле",normal:"поперёк орбиты","normal-in":"противоположно плоскости"})[direction]+").");
    this.updatePositions();
  }
  spawnAsteroid(speedMps) {
    const target=this.selectedRecord;if(!target)return;
    if(this.scenarioObjects.length>=300){this.logEvent("Достигнут лимит в 300 сценарных объектов. Сначала сбрось эксперимент.");return;}
    const state=this.getEciState(target,this.simulationTime);if(!state)return;
    const direction=unitV(state.velocity);
    const initialState={position:addV(state.position,mulV(direction,30)),velocity:addV(state.velocity,mulV(direction,-speedMps/1000))};
    this.scenarioObjects.push({id:"AST-"+Date.now(),kind:"asteroid",name:"Сценарный астероид",targetId:target.id,initialState,epoch:new Date(this.simulationTime),cacheState:null,cacheSeconds:0,mass:1000,previousPosition:{...initialState.position},previousTargetPosition:{...state.position}});
    this.logEvent("Создан сценарный астероид. Он движется к "+target.name+"; скорость сближения "+speedMps+" м/с.");
    this.updatePositions();
  }
  collideSelectedTargets() {
    const a=this.selectedRecord||this.selectedScenarioObject,b=this.targetRecord||this.targetScenarioObject;
    if(a&&b&&a!==b)this.triggerCollision(a,b,null,"Столкновение выбранных объектов");
  }
  triggerCollision(a,b,impactPosition=null,label="Столкновение") {
    const sa=a.currentState||this.getEciState(a,this.simulationTime),sb=b.currentState||this.getEciState(b,this.simulationTime);
    if(!sa||!sb)return;
    const pos=impactPosition||mulV(addV(sa.position,sb.position),0.5);
    const velocity=mulV(addV(sa.velocity,sb.velocity),0.5);
    if(a.id)this.destroyedIds.add(a.id);if(b.id)this.destroyedIds.add(b.id);
    if(a===this.selectedRecord||b===this.selectedRecord){this.selectedRecord=null;document.getElementById("labApplyImpulse").disabled=true;document.getElementById("labSpawnAsteroid").disabled=true;}
    if(a===this.targetRecord||b===this.targetRecord)this.targetRecord=null;
    if(a===this.selectedScenarioObject||b===this.selectedScenarioObject)this.selectedScenarioObject=null;
    if(a===this.targetScenarioObject||b===this.targetScenarioObject)this.targetScenarioObject=null;
    this.selectionMarker.visible=false;this.orbitLine.visible=false;
    document.getElementById("labCollide").disabled=true;
    this.scenarioObjects=this.scenarioObjects.filter(o=>o!==a&&o!==b&&o.targetId!==a.id&&o.targetId!==b.id);
    const requested=Number(document.getElementById("labFragmentCount").value)||32;
    const count=Math.min(requested,Math.max(0,300-this.scenarioObjects.length));
    const seed=Date.now();
    for(let i=0;i<count;i++){
      const z=2*((i+0.5)/count)-1,angle=i*2.399963229728653,rad=Math.sqrt(1-z*z);
      const dir={x:rad*Math.cos(angle),y:rad*Math.sin(angle),z};
      const dv=(4+((i*37+seed%97)%77))/1000;
      const state={position:addV(pos,mulV(dir,0.08+(i%7)*0.015)),velocity:addV(velocity,mulV(dir,dv))};
      this.scenarioObjects.push({id:"FRAG-"+(this.fragmentTotal+i+1),kind:"fragment",name:"Фрагмент "+(this.fragmentTotal+i+1),initialState:state,epoch:new Date(this.simulationTime),cacheState:null,cacheSeconds:0,mass:Math.max(0.05,20/(i+1))});
    }
    this.fragmentTotal+=count;
    this.logEvent(label+": "+a.name+" × "+b.name+". Создано "+count+" модельных фрагментов"+(count<requested?" (достигнут лимит сценарных объектов).":"."));
    if(a===this.selectedScenarioObject||b===this.selectedScenarioObject)this.selectedScenarioObject=null;
    this.updatePositions();
  }
  checkScenarioCollisions() {
    const thresholdKm=0.025;
    const closestOnSegment=(r0,r1)=>{
      const d=subV(r1,r0),den=d.x*d.x+d.y*d.y+d.z*d.z;
      const t=den?Math.max(0,Math.min(1,-(r0.x*d.x+r0.y*d.y+r0.z*d.z)/den)):0;
      return {distance:normV(addV(r0,mulV(d,t))),t};
    };
    const movedRecords=this.records.filter(r=>r.simState&&r.currentEciPosition&&!this.destroyedIds.has(r.id));
    for(const moved of movedRecords){
      for(const other of this.records){
        if(other===moved||this.destroyedIds.has(other.id)||!other.currentEciPosition)continue;
        if(other.simState && String(other.id)<String(moved.id))continue;
        const start=subV(moved.previousEciPosition||moved.currentEciPosition,other.previousEciPosition||other.currentEciPosition);
        const end=subV(moved.currentEciPosition,other.currentEciPosition);
        const closest=closestOnSegment(start,end);
        if(closest.distance<thresholdKm){
          const impact=addV(other.previousEciPosition||other.currentEciPosition,mulV(subV(other.currentEciPosition,other.previousEciPosition||other.currentEciPosition),closest.t));
          this.triggerCollision(moved,other,impact,"Столкновение после изменения орбиты");
          return;
        }
      }
    }
    for(const object of [...this.scenarioObjects]){
      if(!object.currentState)continue;
      for(const record of this.records){
        if(this.destroyedIds.has(record.id)||!record.currentEciPosition)continue;
        const start=subV(object.previousPosition||object.currentState.position,record.previousEciPosition||record.currentEciPosition);
        const end=subV(object.currentState.position,record.currentEciPosition);
        const closest=closestOnSegment(start,end);
        if(closest.distance<thresholdKm){
          const impact=addV(record.previousEciPosition||record.currentEciPosition,mulV(subV(record.currentEciPosition,record.previousEciPosition||record.currentEciPosition),closest.t));
          this.triggerCollision(record,object,impact,object.kind==="asteroid"?"Столкновение астероида":"Вторичное столкновение фрагмента");
          return;
        }
      }
    }
    const objects=this.scenarioObjects;
    for(let i=0;i<objects.length;i++){
      for(let j=i+1;j<objects.length;j++){
        const a=objects[i],b=objects[j];
        if(!a.currentState||!b.currentState)continue;
        const start=subV(a.previousPosition||a.currentState.position,b.previousPosition||b.currentState.position);
        const end=subV(a.currentState.position,b.currentState.position);
        const closest=closestOnSegment(start,end);
        if(closest.distance<thresholdKm){
          const impact=mulV(addV(a.currentState.position,b.currentState.position),0.5);
          this.triggerCollision(a,b,impact,"Столкновение сценарных фрагментов");
          return;
        }
      }
    }
  }
  updateLabCounters() {
    const el=id=>document.getElementById(id);
    el("labScenarioCount").textContent=String(this.scenarioObjects.length);
    el("labEventCount").textContent=String(this.eventCount);
    el("labFragmentTotal").textContent=String(this.fragmentTotal);
    el("labOrbiting").textContent=String(this.scenarioObjects.filter(o=>o.kind==="fragment"&&o.fate?.kind==="orbit").length);
    el("labReentry").textContent=String(this.scenarioObjects.filter(o=>o.kind==="fragment"&&o.fate?.kind==="reentry").length);
    el("labEscaped").textContent=String(this.scenarioObjects.filter(o=>o.kind==="fragment"&&o.fate?.kind==="escape").length);
  }
  logEvent(message) {
    this.eventCount++;
    const log=document.getElementById("labEventLog");
    const empty=log.querySelector(".lab-empty");if(empty)empty.remove();
    const row=document.createElement("div");row.className="lab-event";
    const time=document.createElement("time");time.textContent=this.simulationTime.toLocaleTimeString("ru-RU");
    const text=document.createElement("span");text.textContent=message;
    row.append(time,text);log.prepend(row);this.updateLabCounters();
  }
  resetScenario() {
    this.scenarioObjects=[];this.destroyedIds.clear();
    this.records.forEach(r=>{delete r.simState;delete r.simEpoch;delete r.cacheState;delete r.cacheSeconds;delete r.previousEciPosition;delete r.currentEciPosition;});
    this.selectedRecord=null;this.targetRecord=null;this.selectedScenarioObject=null;this.targetScenarioObject=null;this.selectingTarget=false;this.eventCount=0;this.fragmentTotal=0;this.interventionActive=false;
    this.selectionMarker.visible=false;this.orbitLine.visible=false;
    document.getElementById("labPrimaryName").textContent="Не выбран";
    document.getElementById("labPrimaryMeta").textContent="Выбери точку на глобусе или строку каталога";
    document.getElementById("labTargetName").textContent="Не выбрана";
    document.getElementById("labTargetMeta").textContent="Нажми «Выбрать вторую цель», затем выбери другой объект";
    document.getElementById("labPickTarget").textContent="＋ Выбрать вторую цель";
    document.getElementById("labApplyImpulse").disabled=true;document.getElementById("labSpawnAsteroid").disabled=true;document.getElementById("labCollide").disabled=true;
    document.getElementById("labEventLog").innerHTML='<div class="lab-empty">Эксперимент сброшен. Реальные орбитальные объекты восстановлены.</div>';
    this.updatePositions();this.updateLabCounters();
  }
  showRecord(r) {
    $("#selectedObject").hidden=false;
    $("#selectedName").textContent=r.name;
    $("#selectedType").textContent=r.type;
    $("#selectedId").textContent=r.id;
    $("#selectedAltitude").textContent=r.altitude===null?"нет данных":fmt(r.altitude)+" км (оценка по среднему движению)";
    $("#selectedInclination").textContent=(num(r.omm.INCLINATION)?.toFixed(2)??"—")+"°";
    $("#selectedEpoch").textContent=r.omm.EPOCH||"—";
    $("#selectedStatus").textContent=r.satcat?.OPS_STATUS_CODE||"нет статуса";
  }
  selectPointer(event) {
    const rect=this.renderer.domElement.getBoundingClientRect();
    this.pointer.x=((event.clientX-rect.left)/rect.width)*2-1;
    this.pointer.y=-((event.clientY-rect.top)/rect.height)*2+1;
    this.raycaster.params.Points.threshold=0.09;
    this.raycaster.setFromCamera(this.pointer,this.camera);
    const hits=this.raycaster.intersectObjects([this.points,this.scenarioPoints]);
    const hit=hits[0];
    if(hit?.object===this.points&&this.records[hit.index])this.selectRecord(this.records[hit.index]);
    else if(hit?.object===this.scenarioPoints&&this.scenarioObjects[hit.index])this.selectScenarioObject(this.scenarioObjects[hit.index]);
  }
  renderTable() {
    const body=$("#objectTableBody"),search=$("#objectSearch");
    const render=()=>{
      const q=search.value.trim().toLowerCase();
      const matches=this.records.filter(r=>r.name.toLowerCase().includes(q)||r.id.includes(q)).slice(0,100);
      body.replaceChildren();
      matches.forEach(r=>{
        const tr=document.createElement("tr");
        [r.name,r.id,r.type,r.altitude===null?"—":fmt(r.altitude)+" км"].forEach(v=>{const td=document.createElement("td");td.textContent=v;tr.appendChild(td);});
        tr.addEventListener("click",()=>this.selectRecord(r));
        body.appendChild(tr);
      });
      $("#objectTableCount").textContent="Показано "+matches.length+" из "+this.records.length+" объектов с орбитальными элементами";
    };
    search.addEventListener("input",render); render();
  }
  animate=(timestamp)=>{
    this.animationId=requestAnimationFrame(this.animate);
    if(!this.lastFrameTime)this.lastFrameTime=timestamp;
    const delta=Math.min((timestamp-this.lastFrameTime)/1000,0.25);this.lastFrameTime=timestamp;
    if(this.running){
      const now=Date.now(),scenarioActive=this.scenarioObjects.length||this.interventionActive,effectiveSpeed=scenarioActive?Math.min(this.speed,1/6):this.speed,next=this.simulationTime.getTime()+delta*effectiveSpeed*3600000;
      this.simulationTime=new Date(Math.min(now+720*3600000,next));
      if(next>=now+720*3600000){this.running=false;$("#orbitPlayButton").textContent="▶ Запустить время";}
      $("#orbitTime").value=String(Math.max(0,Math.min(720,Math.round((this.simulationTime.getTime()-now)/3600000))));
      this.positionAccumulator+=delta;if(this.positionAccumulator>=0.5){this.positionAccumulator=0;this.updatePositions();this.updateClock();}}
    this.controls.update();this.renderer.render(this.scene,this.camera);
  };
  destroy(){if(this.animationId)cancelAnimationFrame(this.animationId);if(this.positionTimer)clearInterval(this.positionTimer);this.resizeObserver?.disconnect();this.controls?.dispose();this.renderer?.dispose();}
  resize(){if(!this.renderer)return;const w=this.container.clientWidth||1,h=this.container.clientHeight||1;this.camera.aspect=w/h;this.camera.updateProjectionMatrix();this.renderer.setSize(w,h);}
}
