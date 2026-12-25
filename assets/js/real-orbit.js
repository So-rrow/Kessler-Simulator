import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { json2satrec, propagate, eciToEcf, gstime } from "satellite-js";

const $ = (s) => document.querySelector(s);
const ER_KM = 6371;
const ER_SCENE = 2.15;
const DATA_URL = "./data/catalog.json";
const TEXTURE_URL = "https://assets.science.nasa.gov/content/dam/science/esd/eo/images/bmng/bmng-base/january/world.200401.3x5400x2700.jpg";
const fmt = (n) => new Intl.NumberFormat("ru-RU", { maximumFractionDigits: 0 }).format(Math.round(n));
const num = (v) => Number.isFinite(Number(v)) ? Number(v) : null;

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
    $("#realCatalogNote").textContent="SATCAT: "+fmt(c.satcatRecords)+" записей на орбите · GP/OMM: "+fmt(this.records.length)+" объектов с элементами, пригодными для SGP4.";
    window.dispatchEvent(new Event("orbital-catalog-loaded"));
  }
  updatePositions() {
    const now=this.simulationTime,gmst=gstime(now);
    let valid=0;
    this.records.forEach((r,i)=>{
      const state=propagate(r.satrec,now);
      if(!state?.position)return;
      const p=eciToEcf(state.position,gmst),s=ER_SCENE/ER_KM,o=i*3;
      this.positions[o]=p.x*s; this.positions[o+1]=p.z*s; this.positions[o+2]=-p.y*s; valid++;
    });
    this.points.geometry.attributes.position.needsUpdate=true;
    this.points.geometry.computeBoundingSphere();
    $("#realPositionCount").textContent=fmt(valid);
    $("#realPositionTime").textContent=now.toLocaleTimeString("ru-RU");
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
    const hit=this.raycaster.intersectObject(this.points)[0];
    if(hit&&this.records[hit.index])this.showRecord(this.records[hit.index]);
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
        tr.addEventListener("click",()=>{
          const i=this.records.indexOf(r),a=this.points.geometry.attributes.position;
          const target=new THREE.Vector3(a.getX(i),a.getY(i),a.getZ(i));
          this.controls.target.copy(target); this.camera.position.copy(target.clone().normalize().multiplyScalar(7.5));
          this.showRecord(r);
        });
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
      const now=Date.now(),next=this.simulationTime.getTime()+delta*this.speed*3600000;
      this.simulationTime=new Date(Math.min(now+720*3600000,next));
      if(next>=now+720*3600000){this.running=false;$("#orbitPlayButton").textContent="▶ Запустить время";}
      $("#orbitTime").value=String(Math.max(0,Math.min(720,Math.round((this.simulationTime.getTime()-now)/3600000))));
      this.positionAccumulator+=delta;if(this.positionAccumulator>=0.5){this.positionAccumulator=0;this.updatePositions();this.updateClock();}}
    this.controls.update();this.renderer.render(this.scene,this.camera);
  };
  destroy(){if(this.animationId)cancelAnimationFrame(this.animationId);if(this.positionTimer)clearInterval(this.positionTimer);this.resizeObserver?.disconnect();this.controls?.dispose();this.renderer?.dispose();}
  resize(){if(!this.renderer)return;const w=this.container.clientWidth||1,h=this.container.clientHeight||1;this.camera.aspect=w/h;this.camera.updateProjectionMatrix();this.renderer.setSize(w,h);}
}
