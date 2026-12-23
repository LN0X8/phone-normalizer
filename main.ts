import{readdirSync,readFileSync,writeFileSync}from"fs";
// code:trunk:lengths  (trunk 1 = drop one leading 0)
const T=new Int32Array(1000);
for(const s of"1:0:1024 20:1:1792 27:1:512 30:0:1024 31:1:512 32:1:768 33:1:512 34:0:512 39:0:4032 40:1:512 41:1:512 44:1:1536 45:0:256 46:1:896 47:0:256 48:0:512 49:1:4032 51:1:768 52:0:1024 55:1:3072 56:0:512 60:1:1792 61:1:512 64:1:1792 65:0:256 66:1:768 81:1:1536 82:1:1792 84:1:1536 86:1:3072 90:1:1024 91:1:1024 92:1:1536 94:1:512 212:1:512 234:1:1280 254:1:512 351:0:512 353:1:896 380:1:512 420:0:512 852:0:256 886:1:768 966:1:512 971:1:768 972:1:768".split(" ")){
  const[c,t,m]=s.split(":");
  T[+c]=(+t<<16)|+m;
}
const dir=process.env.MAKEFUN_INPUT_DIR||"/input";
const name=readdirSync(dir)[0];
const buf=readFileSync(dir+"/"+name);
const out=Buffer.alloc(buf.length*4+64);
let o=0;
const dig=new Uint8Array(64);
const low=b=>b|32;
const EXT=[101,120,116,101,110,115,105,111,110];
function extOk(s,e){ // tail buf[s..e), first char letter or #
  let i=s;const b=buf[i];
  if(b===35)i++;
  else if(low(b)===120)i++;
  else if(low(b)===101){
    if(e-i>=9&&EXT.every((c,j)=>low(buf[i+j])===c))i+=9;    else if(e-i>=3&&low(buf[i+1])===120&&low(buf[i+2])===116){i+=3;if(buf[i]===46)i++}
    else return false;
  }else return false;
  while(i<e&&(buf[i]===32||buf[i]===9))i++;
  let n=0;
  while(i<e&&buf[i]>=48&&buf[i]<=57){i++;n++}
  if(n<1||n>6)return false;
  while(i<e&&(buf[i]===32||buf[i]===9))i++;
  return i===e;
}
function line(s,e){
  if(e>s&&buf[e-1]===13)e--;
  let n=0,plus=0,bad=0;
  for(let i=s;i<e;i++){
    const b=buf[i];
    if(b>=48&&b<=57)dig[n++]=b-48;
    else if(b===43){if(plus||n)bad=1;plus=1}
    else if(b===32||b===9||b===45||b===46||b===47||b===40||b===41);
    else if(b===35||(b>=65&&b<=90)||(b>=97&&b<=122)){if(!extOk(i,e))bad=1;break}
    else bad=1;
  }
  let a=0; // start index in dig
  if(!bad){
    if(!n)bad=1;
    else if(plus);
    else if(n>=2&&dig[0]===0&&dig[1]===0)a=2;
    else if(n>=3&&dig[0]===0&&dig[1]===1&&dig[2]===1)a=3;
    else if(dig[0]===0)bad=1;
    else if(n===10&&dig[0]>=2){
      out[o++]=43;out[o++]=49;
      for(let i=0;i<10;i++)out[o++]=dig[i]+48;
      out[o++]=10;return;
    }
  }
  if(!bad){
    let code=0,cl=0,v=0;
    if(dig[a]===0)bad=1;
    for(let l=1;l<=3&&a+l<=n;l++){code=code*10+dig[a+l-1];if(T[code]){cl=l;v=T[code];break}}
    if(!cl)bad=1;
    else{
      let p=a+cl;
      if((v>>16)&&dig[p]===0)p++;
      const len=n-p;
      if(!(v&(1<<len)))bad=1;
      else if(code===39);
      else if(code===1){if(dig[p]<2)bad=1}
      else if(dig[p]===0)bad=1;
      if(!bad){
        out[o++]=43;
        for(let i=a;i<n;i++)if(i>=p||i<a+cl)out[o++]=dig[i]+48;
        out[o++]=10;return;
      }
    }
  }
  out.write("INVALID\n",o);o+=8;
}
let s=0;
for(let i=0;i<buf.length;i++)if(buf[i]===10){line(s,i);s=i+1}
if(s<buf.length)line(s,buf.length);
writeFileSync((process.env.MAKEFUN_OUTPUT_DIR||"/output")+"/"+name.slice(0,-3)+".out",out.subarray(0,o));
