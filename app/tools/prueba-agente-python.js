const net=require('net'),fs=require('fs'),os=require('os'),path=require('path'),{spawn}=require('child_process');
// Prueba el agente Python de la Raspberry Pi contra el gemelo, con un broker MQTT temporal.
const {Twin}=require('../backend/core');const gcode=require('../backend/gcode');
const wait=(c,ms,w)=>new Promise((res,rej)=>{const t0=Date.now();const i=setInterval(()=>{if(c()){clearInterval(i);res()}else if(Date.now()-t0>ms){clearInterval(i);rej(new Error('tiempo agotado: '+w))}},25)});
(async()=>{const aedes=await require('aedes').Aedes.createBroker();const srv=net.createServer(aedes.handle);await new Promise(r=>srv.listen(18831,r));
const py=spawn('python3',[path.join(__dirname,'..','..','integraciones','raspberry-pi','waam_agent_mqtt.py'),'--port','18831','--segundos','40'],{stdio:'inherit'});
const twin=new Twin(fs.mkdtempSync(path.join(os.tmpdir(),'ag-')));twin.cfg.connections=[{id:'t',name:'Agente RPi (Python)',driver:'mqtt',endpoints:[{name:'Ethernet',host:'127.0.0.1',port:18831}],opts:{base:'waam',program:false}}];twin.cfg.activeConnection='t';twin.start();
try{await wait(()=>twin.linkStatus.state==='connected'&&twin.tel.status==='IDLE'&&twin.tel.x===0,8000,'conexión');
twin.command({cmd:'jog',axis:'y',dist:25,f:3000});await wait(()=>Math.abs(twin.tel.y-25)<0.05,6000,'jog');
twin.loadProgram(gcode.generate({forma:'muro',orient:'Y',L:6,capas:2,hCapa:2,x0:5,y0:30,z0:40,vSold:600,tEspera:0.5,tInicio:0.1,tCrater:0.1,zSeguro:5},twin.cfg.gcode),'p.tap');
twin.command({cmd:'start',sha256:twin.program.sha256});await wait(()=>twin.beads.length>=2&&!twin.stream&&!twin.tel.arc,30000,'programa');
const len=twin.beads.reduce((a,b)=>a+Math.hypot(b[b.length-1][0]-b[0][0],b[b.length-1][1]-b[0][1]),0);console.log('OK agente Python MQTT: cordón',len.toFixed(1),'mm (esperado 12), pasadas',twin.beads.length)}catch(e){console.log('FALLA',e.message, twin.tel)}
twin.stop();py.kill();aedes.close();srv.close();setTimeout(()=>process.exit(0),300)})();
