'use client'

import { useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { ArrowRight, BarChart3, Bot, Code2, Coins, Handshake, LayoutGrid, RefreshCw, ShieldCheck, WalletCards } from 'lucide-react'

type Wallet={available_balance?:number;pending_balance?:number;currency?:string;ledger?:unknown[]}
type Payment={id:string;method_type:string;amount:number;currency:string;status:string}
type Negotiation={state:string}
type Risk={score?:number;level?:string}
type Analytics={forecast_next_7_days_volume?:number;confidence?:string|number;trend_daily?:number}
type App={id:string;name:string;category?:string;pricing_model?:string}

async function getJson<T>(url:string):Promise<T>{
 const response=await fetch(url,{cache:'no-store'})
 const data=await response.json().catch(()=>({})) as T & {error?:unknown}
 if(!response.ok) throw new Error(typeof data.error==='string'?data.error:'REQUEST_FAILED')
 return data
}

export default function AdvancedCommercePage(){
 const [wallet,setWallet]=useState<Wallet|null>(null)
 const [payments,setPayments]=useState<Payment[]>([])
 const [negotiations,setNegotiations]=useState<Negotiation[]>([])
 const [risk,setRisk]=useState<Risk|null>(null)
 const [analytics,setAnalytics]=useState<Analytics|null>(null)
 const [apps,setApps]=useState<App[]>([])
 const [status,setStatus]=useState('Listo para operar')
 const [paymentOrderId,setPaymentOrderId]=useState('')
 const [paymentMethod,setPaymentMethod]=useState('stripe')
 const paymentIntentRef=useRef<{fingerprint:string;key:string}|null>(null)
 const [recipient,setRecipient]=useState('')
 const [transferAmount,setTransferAmount]=useState('')
 const transferIntentRef=useRef<{fingerprint:string;key:string}|null>(null)
 const [appName,setAppName]=useState('')
 const [appSlug,setAppSlug]=useState('')

 async function refresh(){
  try{
   setStatus('Sincronizando Credi OS…')
   const [w,p,n,r,a,m]=await Promise.all([
    getJson<{wallet?:Wallet}>('/api/wallet'),
    getJson<{payments?:Payment[]}>('/api/payments/orchestrator'),
    getJson<{negotiations?:Negotiation[]}>('/api/negotiations'),
    getJson<{signal?:Risk}>('/api/risk/signal'),
    getJson<Analytics>('/api/analytics/predictive'),
    getJson<{apps?:App[]}>('/api/apps/marketplace'),
   ])
   setWallet(w.wallet??null);setPayments(p.payments??[]);setNegotiations(n.negotiations??[]);setRisk(r.signal??null);setAnalytics(a);setApps(m.apps??[]);setStatus('Datos sincronizados')
  }catch(error){setStatus(error instanceof Error?error.message:'No fue posible sincronizar')}
 }
 useEffect(()=>{void refresh()},[])

 async function createPayment(){
  const orderId=paymentOrderId.trim()
  if(!orderId)return setStatus('Introduce el UUID de una orden pendiente.')
  const fingerprint=`${orderId}:${paymentMethod}`
  if(!paymentIntentRef.current||paymentIntentRef.current.fingerprint!==fingerprint){
   paymentIntentRef.current={fingerprint,key:crypto.randomUUID()}
  }
  const idempotencyKey=paymentIntentRef.current.key
  try{
   const result=await fetch('/api/payments/rails',{method:'POST',headers:{'Content-Type':'application/json','Idempotency-Key':idempotencyKey},body:JSON.stringify({order_id:orderId,method_type:paymentMethod,idempotency_key:idempotencyKey})})
   const data=await result.json() as {ok?:boolean;error?:unknown;payment?:{id:string};checkout?:{url?:string};next_action?:string}
   if(!result.ok||!data.ok)throw new Error(typeof data.error==='string'?data.error:'No fue posible iniciar el pago')
   setStatus('Operación de pago: '+(data.payment?.id??'—')+' · '+(data.next_action??'registrada'))
   await refresh()
   if(data.checkout?.url)window.location.assign(data.checkout.url)
  }catch(error){setStatus(error instanceof Error?error.message:'Error de pago')}
 }

 async function transfer(){
  const amount=Number(transferAmount)
  if(!recipient||!Number.isFinite(amount)||amount<=0)return setStatus('Completa destinatario e importe para la transferencia.')
  const fingerprint=JSON.stringify({to_user_id:recipient.trim(),amount,currency:'USD'})
  if(!transferIntentRef.current||transferIntentRef.current.fingerprint!==fingerprint){
   transferIntentRef.current={fingerprint,key:crypto.randomUUID()}
  }
  const idempotencyKey=transferIntentRef.current.key
  try{
   const response=await fetch('/api/wallet',{method:'POST',headers:{'Content-Type':'application/json','Idempotency-Key':idempotencyKey},body:JSON.stringify({to_user_id:recipient.trim(),amount,currency:'USD',idempotency_key:idempotencyKey})})
   const data=await response.json() as {error?:unknown}
   if(!response.ok)throw new Error(typeof data.error==='string'?data.error:'Transferencia fallida')
   transferIntentRef.current=null;setTransferAmount('');setRecipient('');setStatus('Transferencia interna registrada.');await refresh()
  }catch(error){setStatus(error instanceof Error?error.message:'Error de wallet')}
 }

 async function createDeveloperApp(){
  if(!appName||!appSlug)return setStatus('Completa nombre y slug de la aplicación.')
  try{
   const response=await fetch('/api/developer/apps',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({name:appName,slug:appSlug,scopes:['catalog:read']})})
   const data=await response.json() as {error?:unknown;app?:{slug:string}}
   if(!response.ok)throw new Error(typeof data.error==='string'?data.error:'No fue posible crear la app')
   setAppName('');setAppSlug('');setStatus('App creada: '+(data.app?.slug??'—'))
  }catch(error){setStatus(error instanceof Error?error.message:'Error de Developer Platform')}
 }

 const cards=[
  {href:'/negociaciones',icon:Handshake,label:'Negociación avanzada',text:'Contraofertas, límites, rondas y modo adaptativo gobernado.'},
  {href:'/pagos',icon:Coins,label:'Payment Orchestrator',text:'Stripe, cripto, transferencia bancaria, wallet y manual en una misma capa.'},
  {href:'/wallet',icon:WalletCards,label:'Credi Wallet',text:'Saldo disponible, ledger e idempotencia para movimientos internos.'},
  {href:'/analytics',icon:BarChart3,label:'Analytics predictivo',text:'Volumen observado, tendencia y pronóstico operativo de corto plazo.'},
  {href:'/developer',icon:Code2,label:'Developer Platform',text:'Apps, scopes y claves API hasheadas para integraciones externas.'},
  {href:'/apps',icon:LayoutGrid,label:'App Marketplace',text:'Registro y publicación de aplicaciones que amplían Credi.'},
 ]

 return (
  <main className="min-h-screen bg-background text-foreground">
   <div className="mx-auto max-w-[1500px] px-4 py-7 sm:px-6 lg:px-8 lg:py-10">
    <section className="rounded-[2rem] border border-border bg-card p-7 shadow-sm sm:p-10">
     <div className="flex flex-col gap-7 lg:flex-row lg:items-end lg:justify-between">
      <div className="max-w-4xl">
       <div className="inline-flex items-center gap-2 rounded-full border border-primary/20 bg-primary/10 px-3 py-1.5 text-[10px] font-black uppercase tracking-[.2em] text-primary"><Bot className="size-3.5"/>Credi Advanced Commerce</div>
       <h1 className="mt-5 text-4xl font-black tracking-tight sm:text-6xl">La capa avanzada del ecosistema Credi</h1>
       <p className="mt-4 text-sm leading-7 text-muted-foreground sm:text-base">Negocia, cobra, administra wallet, mide el negocio, integra software externo y prepara Credi para comercio ejecutado por agentes.</p>
      </div>
      <div className="flex items-center gap-3"><span className="rounded-xl border border-border bg-muted/40 px-4 py-3 text-xs font-bold">{status}</span><button onClick={()=>void refresh()} className="inline-flex items-center gap-2 rounded-xl bg-primary px-4 py-3 text-sm font-black text-primary-foreground"><RefreshCw className="size-4"/>Sincronizar</button></div>
     </div>
    </section>

    <section className="mt-7 grid gap-5 md:grid-cols-2 xl:grid-cols-3">
     {cards.map(({href,icon:Icon,label,text})=><Link key={href} href={href} className="group rounded-3xl border border-border bg-card p-6 shadow-sm transition hover:-translate-y-0.5 hover:border-primary/30 hover:shadow-md"><div className="flex size-12 items-center justify-center rounded-2xl bg-primary/10 text-primary"><Icon className="size-6"/></div><h2 className="mt-5 text-xl font-black">{label}</h2><p className="mt-2 text-sm leading-6 text-muted-foreground">{text}</p><span className="mt-5 inline-flex items-center gap-2 text-sm font-black text-primary">Abrir módulo <ArrowRight className="size-4"/></span></Link>)}
    </section>

    <section className="mt-7 grid gap-5 xl:grid-cols-[.95fr_1.05fr]">
     <div className="rounded-3xl border border-border bg-card p-6">
      <div className="flex items-center gap-3"><WalletCards className="size-5 text-primary"/><div><p className="text-[10px] font-black uppercase tracking-[.18em] text-primary">Wallet</p><h2 className="text-xl font-black">Saldo operativo</h2></div></div>
      <p className="mt-5 text-4xl font-black">{wallet?Number(wallet.available_balance??0).toLocaleString('es-ES',{minimumFractionDigits:2})+' '+(wallet.currency??'USD'):'—'}</p>
      <div className="mt-4 grid grid-cols-2 gap-3"><div className="rounded-2xl border border-border bg-muted/30 p-4"><p className="text-xs text-muted-foreground">Pendiente</p><p className="mt-1 text-lg font-black">{wallet?Number(wallet.pending_balance??0).toLocaleString('es-ES'):'—'}</p></div><div className="rounded-2xl border border-border bg-muted/30 p-4"><p className="text-xs text-muted-foreground">Movimientos</p><p className="mt-1 text-lg font-black">{wallet?.ledger?.length??'—'}</p></div></div>
      <div className="mt-5 grid gap-3 sm:grid-cols-2"><input value={recipient} onChange={e=>setRecipient(e.target.value)} placeholder="ID del destinatario" className="rounded-xl border border-border bg-background px-3 py-3 text-sm"/><input value={transferAmount} onChange={e=>setTransferAmount(e.target.value)} placeholder="Importe USD" type="number" min="0" className="rounded-xl border border-border bg-background px-3 py-3 text-sm"/></div>
      <button onClick={()=>void transfer()} className="mt-3 w-full rounded-xl border border-border px-4 py-3 text-sm font-black">Registrar transferencia interna</button>
     </div>

     <div className="rounded-3xl border border-border bg-card p-6">
      <div className="flex items-center gap-3"><Coins className="size-5 text-primary"/><div><p className="text-[10px] font-black uppercase tracking-[.18em] text-primary">Orchestrator</p><h2 className="text-xl font-black">Crear intención de pago</h2></div></div>
      <div className="mt-5 grid gap-3 sm:grid-cols-2"><input value={paymentOrderId} onChange={e=>setPaymentOrderId(e.target.value)} placeholder="UUID de la orden pendiente" className="rounded-xl border border-border bg-background px-3 py-3 text-sm"/><select value={paymentMethod} onChange={e=>setPaymentMethod(e.target.value)} className="rounded-xl border border-border bg-background px-3 py-3 text-sm"><option value="stripe">Stripe</option><option value="crypto">Crypto</option><option value="bank_transfer">Transferencia bancaria</option><option value="wallet">Credi Wallet</option><option value="manual">Manual</option></select></div>
      <p className="mt-2 text-xs text-muted-foreground">El importe y la moneda se obtienen de la orden en el servidor; no se aceptan importes enviados por el navegador.</p>
      <button onClick={()=>void createPayment()} className="mt-3 w-full rounded-xl bg-primary px-4 py-3 text-sm font-black text-primary-foreground">Iniciar pago seguro</button>
      <div className="mt-5 space-y-2">{payments.slice(0,4).map(p=><div key={p.id} className="flex items-center justify-between rounded-xl border border-border bg-muted/20 px-4 py-3 text-xs"><span className="font-bold">{p.method_type}</span><span>{Number(p.amount).toLocaleString('es-ES')} {p.currency}</span><span className="font-black uppercase">{p.status}</span></div>)}</div>
     </div>
    </section>

    <section className="mt-7 grid gap-5 lg:grid-cols-3">
     <div className="rounded-3xl border border-border bg-card p-6"><p className="text-[10px] font-black uppercase tracking-[.18em] text-primary">Riesgo operativo</p><h2 className="mt-1 text-xl font-black">Señal de confianza</h2><p className="mt-4 text-5xl font-black">{risk?Math.round(Number(risk.score??0)):'—'}<span className="text-lg text-muted-foreground">/100</span></p><p className="mt-2 text-sm text-muted-foreground">Nivel: <strong>{risk?.level??'—'}</strong></p><div className="mt-4 flex items-start gap-3 rounded-2xl bg-muted/30 p-4"><ShieldCheck className="mt-0.5 size-5 shrink-0 text-primary"/><p className="text-xs leading-5 text-muted-foreground">Señal descriptiva para operaciones de marketplace. No determina crédito, financiación ni elegibilidad financiera.</p></div></div>
     <div className="rounded-3xl border border-border bg-card p-6"><p className="text-[10px] font-black uppercase tracking-[.18em] text-primary">Analytics</p><h2 className="mt-1 text-xl font-black">Próximos 7 días</h2><p className="mt-4 text-4xl font-black">{analytics?Number(analytics.forecast_next_7_days_volume??0).toLocaleString('es-ES'):'—'}</p><p className="mt-2 text-sm text-muted-foreground">volumen estimado · confianza {analytics?.confidence??'—'}</p><p className="mt-4 text-xs leading-5 text-muted-foreground">Tendencia diaria: {analytics?Number(analytics.trend_daily??0).toLocaleString('es-ES'):'—'}</p></div>
     <div className="rounded-3xl border border-border bg-card p-6"><p className="text-[10px] font-black uppercase tracking-[.18em] text-primary">Negociaciones</p><h2 className="mt-1 text-xl font-black">Pipeline activo</h2><p className="mt-4 text-4xl font-black">{negotiations.filter(n=>n.state==='open').length}</p><p className="mt-2 text-sm text-muted-foreground">de {negotiations.length} conversaciones comerciales.</p><Link href="/negociaciones" className="mt-5 inline-flex items-center gap-2 text-sm font-black text-primary">Gestionar <ArrowRight className="size-4"/></Link></div>
    </section>

    <section className="mt-7 grid gap-5 xl:grid-cols-[1fr_.8fr]">
     <div className="rounded-3xl border border-border bg-card p-6"><p className="text-[10px] font-black uppercase tracking-[.18em] text-primary">Developer Platform</p><h2 className="mt-1 text-xl font-black">Crea tu aplicación</h2><p className="mt-2 text-sm text-muted-foreground">El primer scope disponible conecta aplicaciones externas con el catálogo Credi.</p><div className="mt-5 grid gap-3 sm:grid-cols-2"><input value={appName} onChange={e=>setAppName(e.target.value)} placeholder="Nombre de la app" className="rounded-xl border border-border bg-background px-3 py-3 text-sm"/><input value={appSlug} onChange={e=>setAppSlug(e.target.value)} placeholder="slug-publico" className="rounded-xl border border-border bg-background px-3 py-3 text-sm"/></div><button onClick={()=>void createDeveloperApp()} className="mt-3 rounded-xl bg-primary px-4 py-3 text-sm font-black text-primary-foreground">Registrar aplicación</button></div>
     <div className="rounded-3xl border border-border bg-card p-6"><p className="text-[10px] font-black uppercase tracking-[.18em] text-primary">App Marketplace</p><h2 className="mt-1 text-xl font-black">Apps publicadas</h2><div className="mt-4 space-y-3">{apps.length?apps.slice(0,5).map(a=><div key={a.id} className="rounded-2xl border border-border p-4"><p className="font-black">{a.name}</p><p className="mt-1 text-xs text-muted-foreground">{a.category??'—'} · {a.pricing_model??'—'}</p></div>):<p className="rounded-2xl bg-muted/30 p-4 text-sm text-muted-foreground">Todavía no hay aplicaciones publicadas.</p>}</div></div>
    </section>
   </div>
  </main>
 )
}
