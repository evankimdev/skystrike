// Offline map generator. Coordinates are metres east and north.
#include <algorithm>
#include <cmath>
#include <cstdint>
#include <cstdio>
#include <vector>
using namespace std;
float sat(float x){return clamp(x,0.f,1.f);}
float sm(float a,float b,float x){float u=sat((x-a)/(b-a));return u*u*(3-2*u);}
float mixf(float a,float b,float t){return a+(b-a)*t;}
float hash2(int x,int y){
 unsigned n=x*1597334677u+y*3812015801u;
 n=(n^(n>>16))*0x7feb352du;n=(n^(n>>15))*0x846ca68bu;
 return (n^(n>>16))*(2.f/4294967296.f)-1;
}
float noise(float x,float y){
 int a=floorf(x),b=floorf(y);float u=sm(0,1,x-a),v=sm(0,1,y-b);
 return mixf(mixf(hash2(a,b),hash2(a+1,b),u),mixf(hash2(a,b+1),hash2(a+1,b+1),u),v);
}
float fb(float x,float y,int count=6){
 float sum=0,amp=.64;
 for(int i=0;i<count;i++){
  sum+=noise(x,y)*amp;float t=x*1.64+y*1.25+38;y=y*1.64-x*1.25;x=t;amp*=.51;
 }
 return sum;
}
struct RGB{
 float r,g,b;
 RGB operator+(RGB v)const{return {r+v.r,g+v.g,b+v.b};}
 RGB operator*(float f)const{return {r*f,g*f,b*f};}
};
RGB blend(RGB a,RGB b,float t){return a*(1-t)+b*t;}
void pixel(FILE* f, RGB c){
 for(float v:{c.r,c.g,c.b}) putc(int(clamp(v,0.f,255.f)),f);
}
float sq(float x){return x*x;}
float river(float y){
 return 570*sinf(y*.00132+2.4)+310*sinf(y*.00068-1.8)+120*sinf(y*.0027)+110*fb(y/700,2);
}
float heightAt(float x,float y){
 float channel=river(y);
 float bank=abs(x-channel)-92-38*noise(y/460,9)-16*fb(x/60,y/60);
 float dist=abs(x-.43f*channel-230*noise(y/1700,8));
 float toe=sm(380,2600,dist+340*fb(x/820,y/820));
 float massif=sm(1400,5300,dist+580*noise(x/2000,y/3000));
 float end=sm(16200,23700,y+1200*fb(x/3300,y/3300));
 float alpine=max(massif,end);
 // Warp the watershed, then form nested ridges with diminishing relief in gullies.
 float u=(x+490*fb(x/1300,y/1800))/2100;
 float v=(y+590*fb(x/2000+5,y/2000))/2600;
 float ridges=0,amp=1,weight=1;
 for(int i=0;i<9;i++){
  float r=1-abs(noise(u,v));r=r*r*weight;weight=sat(r*1.9+.12);
  ridges+=amp*(r-.43);float t=u*1.72-v*1.13;v=v*1.72+u*1.13;u=t+37;amp*=.52;
 }
 float folds=fb(x/1100,y/1560);
 float relief=toe*(405+280*folds+130*ridges)+alpine*(860+410*ridges+400*folds);
 relief+=max(alpine,toe)*fb(x/160,y/220)*31;
 float meadow=36+52*fb(x/470,y/620)+11*fb(x/95,y/95);
 return max(-25.f,min(bank*.34f,9.f)+sm(0,390,bank)*max(2.f,meadow)
       +sm(55,780,bank)*max(0.f,relief)+end*870);
}
const int W=3072,H=4096;
vector<float> heights(W*H);
float h(int x,int y){return heights[clamp(y,0,H-1)*W+clamp(x,0,W-1)];}
void land(){
 FILE *tex=fopen("land.raw","wb"),*grid=fopen("grid.raw","wb");
 for(int j=0;j<H;j++)for(int i=0;i<W;i++)
  heights[j*W+i]=heightAt(i*8-12288,j*8-4096);
 for(int j=0;j<=H;j+=2)for(int i=0;i<=W;i+=2){
  int16_t value=roundf(h(i,j)*2);fwrite(&value,2,1,grid);
 }
 fclose(grid);
 // Sun from upper left. Sweep the horizon across each scanline.
 for(int j=0;j<H;j++){
  float horizon=-100;
  for(int i=0;i<W;i++){
   float z=h(i,j),x=i*8,y=j*8;
   float dx=(h(i+1,j)-h(i-1,j))/16,dy=(h(i,j+1)-h(i,j-1))/16;
   float slope=sqrtf(dx*dx+dy*dy);
   float grain=hash2(i,j),grain2=fb(x/54,y/62,4);
   float shadow=sm(-30,4,z-horizon);horizon=max(horizon,z)-6;
   float sun=sat((dx*.8+.6+.075*grain)/sqrtf(1+slope*slope))*shadow;
   float cloud=.49+.51*sm(-.33,.2,fb(x/2100,y/1900,4)+.14);
   float occlusion=0;
   for(int s:{2,7,24})occlusion+=sat(((h(i+s,j)+h(i-s,j)+h(i,j+s)+h(i,j-s))*.25-z)/(s*8));
   float woods=fb(x/465,y/520)+.36*grain2+.19*noise(x/1180,y/850);
   float forest=sm(-.22,.1,woods+.32*sm(40,250,z))*sm(6,22,z)*sm(1050,680,z+190*grain2);
   float rock=sm(.51,.95,slope+.21*grain2+.13*grain+.54*sm(710,1250,z));
   float snow=sm(1290,1570,z+340*grain2+170*grain-405*(slope-.45));
   RGB grass=blend({111,127,60},{164,150,89},sat(.4+grain2*.54));
   RGB c=blend(grass,{33,61,43},forest);
   c=blend(c,{127,121,114},rock);
   c=blend({174,164,137},c,sm(3,10,z+grain2*4));
   c=c*(1+.16*grain2+grain*(.09+.18*forest+.12*rock));
   c=blend(c,{241,247,255},snow);
   float key=sun*cloud;
   float ao=1-.36*sat(occlusion);
   c={c.r*(.33f+key*.91f)*ao,c.g*(.4f+key*.79f)*ao,c.b*(.55f+key*.63f)*ao};
   pixel(tex,c);
  }
 }
 fclose(tex);
}
float cloudField(float x,float y,float z,int n){
 float f=0,amp=.65;
 for(int i=0;i<n;i++){
  int k=floorf(z);
  f+=mixf(noise(x+31*k,y),noise(x+31*(k+1),y),sm(0,1,z-k))*amp;
  float t=x*1.6+y*1.29;y=y*1.6-x*1.29;x=t+37;z=z*2.03+7;amp*=.57;
 }
 return f;
}
void sky(bool overhead){
 FILE *f=fopen(overhead?"zenith.raw":"sky.raw","wb");
 for(int j=0;j<(overhead?1536:640);j++)for(int i=0;i<(overhead?1536:8192);i++){
  float s=i/4096.f-1;float a=s*(1+2.14159265f*s*s),e=.56f*j/640;
  float x=sinf(a),y=cosf(a);
  // Planar cap shares the horizon panorama's cloud field, without a pole singularity.
  if(overhead){
   x=(i+.5f)/320-2.4f;y=(j+.5f)/320-2.4f;
   float r=sqrtf(x*x+y*y);
   e=1/r;x*=e;y*=e;
  }
  RGB blue=blend({202,224,245},{32,94,176},1-expf(-e*7));
  blue=blend(blue,{26,74,145},sm(.2,.56,e));
  float light=0,opacity=0;
  // Integrate a shallow cumulus layer from cloud base to top.
  if(e>.012)for(int k=0;k<74;k++){
   float h=(k+.5)/74;
   float t=(1+.25*h)/e;
   float u=x*t*1.16+8,v=y*t*1.16+2,w=h*.82+2;
   float base=cloudField(u,v,w,3);
   float cut=.235+.78*sq(h-.25)+.3*sm(.14,0,h);
   if(base<cut-.16)continue;
   float density=cloudField(u,v,w,8)-cut;
   if(density<=0)continue;
   float lit=sat(.32+(density+cut-cloudField(u-.12,v,w+.11,5))*2.65+h*.69-.45*density);
   float alpha=(1-opacity)*sat(density*4.6);
   light+=alpha*lit;opacity+=alpha;
   if(opacity>.995)break;
  }
  RGB c=blend({112,135,169},{255,254,255},sat(light/(opacity+.001)));
  pixel(f,blend(blue,c,opacity*sm(.015,.15,e)));
 }
 fclose(f);
}
int main(int argc,char** argv){
 if(argc>1 && argv[1][0]=='s')sky(false);
 else if(argc>1 && argv[1][0]=='z')sky(true);else land();
}
