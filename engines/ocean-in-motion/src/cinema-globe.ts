import * as THREE from 'three';

const PRESETS:Record<string,[number,number,number]>={
  global:[-34,17,8.7],gulf:[-66,35,5.9],kuroshio:[149,33,5.9],
  agulhas:[29,-36,5.9],southern:[20,-55,7.6],
};

/** The NASA film is used only as a rendered, equirectangular texture. */
export class CinemaGlobe {
  private renderer:THREE.WebGLRenderer;
  private scene=new THREE.Scene();
  private camera=new THREE.PerspectiveCamera(42,1,.1,100);
  private globe:THREE.Mesh;
  private texture:THREE.VideoTexture;
  private raf=0;
  private observer:ResizeObserver;
  private pointer?:{x:number;y:number};
  private yaw=-.6;private pitch=.3;private distance=8.7;
  private target=[-.6,.3,8.7];
  private last=performance.now();
  private tour=false;private tourStarted=0;
  constructor(private canvas:HTMLCanvasElement, video:HTMLVideoElement){
    this.renderer=new THREE.WebGLRenderer({canvas,antialias:true,preserveDrawingBuffer:true,powerPreference:'high-performance'});
    this.renderer.setPixelRatio(Math.min(devicePixelRatio,2));
    this.renderer.outputColorSpace=THREE.SRGBColorSpace;
    this.renderer.setClearColor('#03080e');
    this.texture=new THREE.VideoTexture(video);
    this.texture.colorSpace=THREE.SRGBColorSpace;
    this.texture.wrapS=THREE.RepeatWrapping;
    this.texture.minFilter=THREE.LinearFilter;
    const material=new THREE.ShaderMaterial({uniforms:{film:{value:this.texture}},
      vertexShader:'varying vec2 vUv;void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
      fragmentShader:'uniform sampler2D film;varying vec2 vUv;void main(){vec2 q=vec2(fract(vUv.x+.25),vUv.y);gl_FragColor=texture2D(film,q);\n#include <colorspace_fragment>\n}' });
    this.globe=new THREE.Mesh(new THREE.SphereGeometry(2.5,96,64),material);
    this.scene.add(this.globe);
    const aura=new THREE.Mesh(new THREE.SphereGeometry(2.58,64,48),new THREE.ShaderMaterial({transparent:true,side:THREE.BackSide,depthWrite:false,
      vertexShader:'varying vec3 n;varying vec3 v;void main(){n=normalize(normalMatrix*normal);vec4 p=modelViewMatrix*vec4(position,1.);v=normalize(-p.xyz);gl_Position=projectionMatrix*p;}',
      fragmentShader:'varying vec3 n;varying vec3 v;void main(){float a=pow(1.-abs(dot(n,v)),3.);gl_FragColor=vec4(.10,.67,.84,a*.3);}' }));
    this.scene.add(aura);
    this.observer=new ResizeObserver(()=>this.resize());this.observer.observe(canvas);this.resize();
    canvas.addEventListener('pointerdown',this.down);canvas.addEventListener('pointermove',this.move);
    canvas.addEventListener('pointerup',this.up);canvas.addEventListener('pointercancel',this.up);
    canvas.addEventListener('wheel',this.wheel,{passive:false});
    this.animate();
  }
  preset(name:string){const p=PRESETS[name]||PRESETS.global;this.target=[p[0]*Math.PI/180,p[1]*Math.PI/180,p[2]];this.tour=false;}
  startTour(){this.tour=true;this.tourStarted=performance.now();}
  stopTour(){this.tour=false;}
  private down=(e:PointerEvent)=>{this.tour=false;this.pointer={x:e.clientX,y:e.clientY};this.canvas.setPointerCapture(e.pointerId)};
  private move=(e:PointerEvent)=>{if(!this.pointer)return;this.target[0]-=(e.clientX-this.pointer.x)*.006;this.target[1]=Math.max(-1.35,Math.min(1.35,this.target[1]+(e.clientY-this.pointer.y)*.006));this.pointer={x:e.clientX,y:e.clientY};};
  private up=()=>{this.pointer=undefined};
  private wheel=(e:WheelEvent)=>{e.preventDefault();this.tour=false;this.target[2]=Math.max(3.3,Math.min(13,this.target[2]*Math.exp(e.deltaY*.001)));};
  private resize(){const w=this.canvas.clientWidth,h=this.canvas.clientHeight;if(!w||!h)return;this.renderer.setSize(w,h,false);this.camera.aspect=w/h;this.camera.updateProjectionMatrix();}
  private animate=()=>{
    this.raf=requestAnimationFrame(this.animate);
    const now=performance.now(),dt=Math.min((now-this.last)/1000,.1);this.last=now;
    if(this.tour){const sequence=['global','kuroshio','agulhas','gulf','southern'];const i=Math.floor((now-this.tourStarted)/6000)%sequence.length;const p=PRESETS[sequence[i]];this.target=[p[0]*Math.PI/180,p[1]*Math.PI/180,p[2]];}
    const k=1-Math.exp(-dt*2.8);
    this.yaw+=(this.target[0]-this.yaw)*k;this.pitch+=(this.target[1]-this.pitch)*k;this.distance+=(this.target[2]-this.distance)*k;
    const cp=Math.cos(this.pitch);this.camera.position.set(this.distance*cp*Math.sin(this.yaw),this.distance*Math.sin(this.pitch),this.distance*cp*Math.cos(this.yaw));this.camera.lookAt(0,0,0);
    this.renderer.render(this.scene,this.camera);
  };
  still(){
    const w=this.canvas.clientWidth,h=this.canvas.clientHeight,old=this.renderer.getPixelRatio();
    const ratio=Math.max(old,Math.min(old*2,4096/Math.max(w,h),this.renderer.capabilities.maxTextureSize/Math.max(w,h)));
    try{
      this.renderer.setPixelRatio(ratio);this.renderer.setSize(w,h,false);this.renderer.render(this.scene,this.camera);
      const image=document.createElement('canvas');image.width=this.canvas.width;image.height=this.canvas.height;
      image.getContext('2d')!.drawImage(this.canvas,0,0);
      return {url:image.toDataURL('image/png'),width:image.width,height:image.height};
    }finally{this.renderer.setPixelRatio(old);this.renderer.setSize(w,h,false);this.renderer.render(this.scene,this.camera)}
  }
  dispose(){cancelAnimationFrame(this.raf);this.observer.disconnect();this.canvas.removeEventListener('pointerdown',this.down);this.canvas.removeEventListener('pointermove',this.move);this.canvas.removeEventListener('pointerup',this.up);this.canvas.removeEventListener('pointercancel',this.up);this.canvas.removeEventListener('wheel',this.wheel);for(const object of this.scene.children){if(object instanceof THREE.Mesh){object.geometry.dispose();(object.material as THREE.Material).dispose()}}this.texture.dispose();this.renderer.dispose();}
}
