import type { RelationshipGraphPresentation, RelationshipNode } from './relationship-graph';
export type DemoFactors = Readonly<{ theme:number;chain:number;price:number;activity:number;news:null;denominator:1 }>;
export function createSecondaryRelationshipDemo(subject: {code:string;name:string}, theme: string) {
  const center=`subject-${subject.code}`;
  const node=(id:string,zh:string,en:string,type:RelationshipNode['type'],level=1)=>({id,label:{zh,en},type,level,prototype:true,capability:'PROTOTYPE' as const});
  const nodes=[node(center,subject.name,subject.name,'stock',0),node('demo-theme',theme,theme,'theme'),
    node('demo-semiconductors','半导体','Semiconductors','industry-chain'),node('demo-design','芯片设计','Chip design','industry-chain'),
    node('demo-gigadevice','兆易创新','GigaDevice','stock'),node('demo-will','韦尔股份','Will Semi','stock'),
    node('demo-smic','中芯国际','SMIC','stock',2),node('demo-electronics','电子制造','Electronics','industry-chain',2)];
  const factors: Record<string,DemoFactors>={};
  const pairs: [string,string,number,number,number,number][]=[
    [center,'demo-theme',.9,.4,.7,.65],[center,'demo-semiconductors',.85,.8,.6,.55],
    [center,'demo-design',.8,.9,.68,.7],[center,'demo-gigadevice',.8,.5,.75,.72],
    ['demo-theme','demo-will',.7,.5,.66,.61],['demo-semiconductors','demo-smic',.85,.8,.64,.58],
    ['demo-design','demo-gigadevice',.8,.85,.7,.6],['demo-smic','demo-electronics',.55,.9,.6,.65],
    ['demo-will','demo-electronics',.6,.7,.75,.65],
  ];
  const edges=pairs.map(([source,target,theme,chain,price,activity],index)=>{
    const id=`secondary-demo-${index}`;factors[id]={theme,chain,price,activity,news:null,denominator:1};
    return {id,source,target,relationship:'high-related-stock' as const,
      value:{amount:theme*.35+chain*.15+price*.3+activity*.2,metric:'coefficient' as const,scale:'coefficient',unit:'0–1',direction:'undirected' as const},
      provenance:{status:'PROTOTYPE' as const,label:{zh:'演示因子，非真实研究结论',en:'Demo factors, not research conclusions'}}};
  });
  const presentation: RelationshipGraphPresentation={nodes,edges,initialCenterId:center,prototype:true,capability:'PROTOTYPE',provenance:{status:'PROTOTYPE',label:{zh:'原型 / 演示关联数据',en:'PROTOTYPE / DEMO RELATIONSHIPS'}}};
  return {presentation,factors};
}
