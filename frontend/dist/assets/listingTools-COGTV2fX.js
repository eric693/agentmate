import{p as m,l,P as b}from"./labels-DRJ9heWW.js";function f(e){var n,a,c;const r=(e.documents??[]).map(s=>s.kind),$=e.propertyType==="LAND"||e.propertyType==="PARKING",t=[{label:"照片 5 張以上",ok:(((n=e.photos)==null?void 0:n.length)??0)>=5,weight:20,tip:`目前 ${((a=e.photos)==null?void 0:a.length)??0} 張，平台上照片多的物件點閱率高很多`},{label:"價格",ok:e.price!=null,weight:10,tip:"填開價"},{label:"坪數",ok:e.buildingPing!=null||$&&e.landPing!=null,weight:10,tip:"填權狀坪數"},{label:"格局",ok:$||e.rooms!=null,weight:5,tip:"填房廳衛"},{label:"樓層",ok:$||!!e.floor,weight:5,tip:"填所在樓層／總樓層"},{label:"屋齡",ok:$||e.builtYear!=null,weight:5,tip:"填建築完成年"},{label:"物件介紹 80 字以上",ok:(e.description??"").length>=80,weight:10,tip:"寫生活機能、交通、屋況亮點"},{label:"特色標籤 3 個以上",ok:(((c=e.features)==null?void 0:c.length)??0)>=3,weight:5,tip:"例：近捷運、有陽台、採光好"},{label:"對外地址（路段）",ok:!!e.addressPublic,weight:5,tip:"分享頁與刊登用，例：中山區南京東路二段"},{label:"屋主資料",ok:!!e.ownerId||!!e.owner,weight:5,tip:"連結屋主"},{label:"委託期間",ok:!!e.mandateEnd,weight:10,tip:"填委託起訖日，系統才會提醒到期"},{label:"委託書已上傳",ok:r.includes("委託書"),weight:10,tip:"到「文件」分頁上傳簽好的委託書"}],p=t.reduce((s,o)=>s+o.weight,0),u=t.filter(s=>s.ok).reduce((s,o)=>s+o.weight,0);return{score:Math.round(u/p*100),checks:t,missing:t.filter(s=>!s.ok)}}const k=e=>e>=80?"bg-green-100 text-green-700":e>=60?"bg-amber-100 text-amber-700":"bg-red-100 text-red-600";function h(e){const r=e.dealType==="SALE",$=e.builtYear?new Date().getFullYear()-e.builtYear:null;return[["類型",b[e.propertyType]],["格局",l(e)],["權狀坪數",e.buildingPing?`${Number(e.buildingPing)} 坪`:""],["主建物",e.mainPing?`${Number(e.mainPing)} 坪`:""],["土地坪數",e.landPing?`${Number(e.landPing)} 坪`:""],["樓層",e.floor?`${e.floor}${e.totalFloors?` / ${e.totalFloors}`:""} 樓`:""],["屋齡",$!=null?`${$} 年`:""],["車位",e.parking??""],["座向",e.orientation??""],["管理費",e.managementFee?`${Number(e.managementFee).toLocaleString()} 元/月`:""],["社區",e.community??""],["單價",r&&e.price&&e.buildingPing?`${(Number(e.price)/Number(e.buildingPing)).toFixed(1)} 萬/坪`:""]].filter(([,t])=>t)}function P(e,r,$){const t=e.dealType==="SALE",p=m(e.dealType,e.price),u=`${e.city??""}${e.district??""}${e.addressPublic?` ${e.addressPublic}`:""}`,d=h(e),n=e.features??[],a=[r!=null&&r.name?`${$?`${$} `:""}${r.name}`:$,r==null?void 0:r.phone].filter(Boolean).join(" "),c=[e.buildingPing?`${Number(e.buildingPing)}坪`:"",l(e),e.floor?`${e.floor}樓`:""].filter(Boolean).join("・"),s=`${e.community||e.district||""}${n[0]?`｜${n[0]}`:""}｜${c}`.slice(0,30),o=(e.description??"").trim();return[{key:"591",name:"591 房屋交易",hint:"標題限 30 字；規格欄位請照下方填，介紹貼到「屋況說明」",title:s,body:[`【${t?"出售":"出租"}】${e.title}`,`📍 ${u}`,`💰 ${p}`,"",...d.map(([i,g])=>`▸ ${i}：${g}`),n.length?`
✨ 特色：${n.join("、")}`:"",o?`
${o}`:"",a?`
📞 ${a}`:"",`物件編號 ${e.code}`].filter(i=>i!=="").join(`
`)},{key:"housefun",name:"好房網",hint:"標題 30 字內；「物件介紹」欄貼內文，特色可勾選對應標籤",title:`${e.title}｜${c}`.slice(0,30),body:[`■ ${e.title}（${t?"出售":"出租"}）`,`■ ${u}`,`■ ${t?"總價":"租金"}：${p}`,"",...d.map(([i,g])=>`・${i}：${g}`),n.length?`
【特色】${n.join("／")}`:"",o?`
【物件介紹】
${o}`:"",a?`
【聯絡】${a}`:"",`物件編號 ${e.code}`].filter(i=>i!=="").join(`
`)},{key:"rakuya",name:"樂屋網",hint:"標題 25 字內；「物件特色」欄可貼特色，「詳細介紹」貼內文",title:`${e.title}｜${c}`.slice(0,25),body:[`${e.title}（${t?"售":"租"} ${p}）`,u,"","【物件資訊】",...d.map(([i,g])=>`${i}：${g}`),n.length?`
【物件特色】
${n.map(i=>`・${i}`).join(`
`)}`:"",o?`
【詳細介紹】
${o}`:"",a?`
洽詢：${a}`:""].filter(i=>i!=="").join(`
`)},{key:"fb",name:"Facebook 社團／粉專",hint:"口語、加表情符號，結尾附分享頁連結",body:[`🏠 ${t?"好屋出售":"優質出租"}｜${e.title}`,`📍 ${u}`,`💰 ${p}${t&&e.price&&e.buildingPing?`（約 ${(Number(e.price)/Number(e.buildingPing)).toFixed(1)} 萬/坪）`:""}`,c?`📐 ${c}`:"",n.length?`
${n.map(i=>`✅ ${i}`).join(`
`)}`:"",o?`
${o.slice(0,300)}${o.length>300?"…":""}`:"",e.shareUrl?`
👉 看照片與詳細資料：${e.shareUrl}`:"",a?`📞 ${a}（歡迎私訊預約看屋）`:"",`
#${(e.district??"").replace(/區$/,"")}${t?"買房":"租屋"} #${b[e.propertyType]??""} #${e.city??""}${t?"房屋":"租屋"}`].filter(i=>i!=="").join(`
`)},{key:"line",name:"LINE 傳給客戶",hint:"短版，適合直接傳給配對到的客戶",body:[`【${e.title}】${p}`,`${u}・${c}`,n.slice(0,3).join("・"),e.shareUrl??""].filter(Boolean).join(`
`)}]}export{f as c,P as p,k as s};
