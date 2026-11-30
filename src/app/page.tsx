import Image from "next/image";
import Link from "next/link";
import {
  ArrowRight,
  BadgeCheck,
  Building2,
  Globe2,
  MessageCircle,
  PackageCheck,
  Radio,
  ShieldCheck,
  ShoppingBag,
  Sparkles,
  Store,
  Users,
  Video,
  Zap,
} from "lucide-react";
import CrediContactDirectory from "@/components/chat/CrediContactDirectory";
import "@/styles/credi-home.css";

export default function HomePage() {
  return (
    <main className="credi-home">
      <section className="credi-home-hero">
        <div className="credi-home-aurora" aria-hidden="true" />
        <div className="credi-home-hero-inner">
          <div className="credi-home-copy">
            <p className="credi-home-eyebrow"><Users aria-hidden="true" /> Una comunidad para descubrir, conversar, publicar, vender y crecer.</p>
            <h1>Descubre. Conecta.<span>Haz comercio.</span></h1>
            <p className="credi-home-lead">Tu muro social y tu comercio viven en la misma experiencia. Un mercado conectado con personas, tiendas y empresas. Encuentra productos, presenta tus ofertas y continúa cada oportunidad desde el mismo ecosistema.</p>
            <div className="credi-home-actions">
              <Link href="/marketplace#catalogo" className="credi-home-button credi-home-button-primary"><ShoppingBag aria-hidden="true" /> Explorar catálogos <ArrowRight aria-hidden="true" /></Link>
              <Link href="/products/create" className="credi-home-button credi-home-button-secondary"><Store aria-hidden="true" /> Ofrecer un producto</Link>
            </div>
            <div className="credi-home-proof" aria-label="Ventajas de Credi">
              <span><PackageCheck aria-hidden="true" /> Ofertas publicadas</span>
              <span><ShieldCheck aria-hidden="true" /> Controles de confianza</span>
              <span><Radio aria-hidden="true" /> Comercio conectado a LIVE</span>
            </div>
          </div>
          <div className="credi-home-visual">
            <Image
              src="/visuals/credi-ecosystem-orbit.svg"
              alt="Ilustración animada del ecosistema Credi que conecta comunidad, B2C, B2B, directorio y Credi LIVE."
              fill
              priority
              sizes="(max-width: 900px) 100vw, 48vw"
              className="credi-home-visual-image"
            />
            <div className="credi-home-visual-caption"><Sparkles aria-hidden="true" /><span>Un solo ecosistema. Infinitas oportunidades.</span></div>
          </div>
        </div>
      </section>

      <section className="credi-home-section credi-home-ecosystem">
        <div className="credi-home-section-heading">
          <span className="credi-home-overline">Un solo ecosistema</span>
          <h2>Personas, negocios y oportunidades conectados.</h2>
          <p>Compra, vende, conversa y presenta tu negocio sin fragmentar la experiencia.</p>
        </div>
        <div className="credi-home-card-grid credi-home-three">
          <article className="credi-home-card">
            <span className="credi-home-icon"><ShoppingBag aria-hidden="true" /></span>
            <h3>B2C</h3><h4>Compra y venta directa</h4>
            <p>Descubre productos, tiendas y ofertas de la comunidad Credi.</p>
            <Link href="/marketplace">Explorar Marketplace <ArrowRight aria-hidden="true" /></Link>
          </article>
          <article className="credi-home-card">
            <span className="credi-home-icon credi-home-icon-violet"><Building2 aria-hidden="true" /></span>
            <h3>B2B</h3><h4>Negocio mayorista</h4>
            <p>Conecta con empresas y proveedores para presentar lotes y oportunidades comerciales.</p>
            <Link href="/b2b">Explorar B2B <ArrowRight aria-hidden="true" /></Link>
          </article>
          <article className="credi-home-card">
            <span className="credi-home-icon credi-home-icon-green"><Users aria-hidden="true" /></span>
            <h3>Directorio Credi</h3><h4>Conexiones con confianza</h4>
            <p>Encuentra vendedores, proveedores, empresarios y afiliados por PIN Credi o número internacional, sin exponer públicamente el teléfono.</p>
            <Link href="/red-comercial">Abrir directorio <ArrowRight aria-hidden="true" /></Link>
          </article>
        </div>
      </section>

      <section className="credi-home-section credi-home-directory">
        <CrediContactDirectory />
      </section>

      <section className="credi-home-section">
        <div className="credi-home-section-heading">
          <span className="credi-home-overline">Comunidad y transmisión</span>
          <h2>Tu comunidad también es tu espacio de comercio.</h2>
          <p>Las conversaciones, publicaciones y presentaciones en directo forman parte de la misma experiencia.</p>
        </div>
        <div className="credi-home-card-grid credi-home-two">
          <Link href="/social" className="credi-home-feature-card">
            <span className="credi-home-feature-icon"><MessageCircle aria-hidden="true" /></span>
            <div><span className="credi-home-overline">Comunidad</span><h3>Personas y conversaciones</h3><p>Comparte publicaciones, descubre contenido y continúa las conversaciones desde el Muro Credi.</p><strong>Ir al Muro <ArrowRight aria-hidden="true" /></strong></div>
          </Link>
          <Link href="/live" className="credi-home-feature-card credi-home-live-card">
            <span className="credi-home-feature-icon"><Radio aria-hidden="true" /></span>
            <div><span className="credi-home-overline">LIVE Commerce</span><h3>Presentaciones en directo</h3><p>Conecta productos, audiencia y conversación dentro de Credi LIVE.</p><strong>Entrar a LIVE <ArrowRight aria-hidden="true" /></strong></div>
          </Link>
        </div>
      </section>

      <section className="credi-home-live-studio">
        <div className="credi-home-live-glow" aria-hidden="true" />
        <div className="credi-home-live-inner">
          <div>
            <span className="credi-home-overline">Credi LIVE Studio</span>
            <h2>Studio LIVE pensado para vender, conversar y medir.</h2>
            <p>Prepara tu presentación, organiza productos y ofertas, conversa con tu audiencia y consulta las herramientas disponibles desde un mismo espacio.</p>
            <Link href="/live" className="credi-home-button credi-home-button-primary"><Video aria-hidden="true" /> Abrir Studio LIVE <ArrowRight aria-hidden="true" /></Link>
          </div>
          <div className="credi-home-live-points">
            <span><Video aria-hidden="true" /> Cámara y presentación</span>
            <span><MessageCircle aria-hidden="true" /> Chat y comunidad</span>
            <span><ShoppingBag aria-hidden="true" /> Productos y ofertas</span>
            <span><Zap aria-hidden="true" /> Métricas y actividad</span>
          </div>
        </div>
      </section>

      <section className="credi-home-section">
        <div className="credi-home-section-heading">
          <span className="credi-home-overline">Un portal</span>
          <h2>Todo lo que necesitas, a un acceso de distancia.</h2>
          <p>La navegación es común para toda la plataforma. Comunidad, comercio, comunicación y herramientas empresariales dentro de una sola experiencia. Entra directamente al área que necesitas y conserva el contexto de tu cuenta.</p>
        </div>
        <div className="credi-home-card-grid credi-home-four">
          <Link href="/social" className="credi-home-shortcut"><Users aria-hidden="true" /><strong>Comunidad</strong><span>Publicaciones y conversaciones</span></Link>
          <Link href="/publish" className="credi-home-shortcut"><Sparkles aria-hidden="true" /><strong>Crear contenido</strong><span>Publica y presenta tus ofertas</span></Link>
          <Link href="/marketplace" className="credi-home-shortcut"><Store aria-hidden="true" /><strong>Marketplace</strong><span>Catálogos y productos</span></Link>
          <Link href="/analytics" className="credi-home-shortcut"><Globe2 aria-hidden="true" /><strong>Herramientas</strong><span>Gestión y crecimiento</span></Link>
        </div>
        <div className="credi-home-portal-actions">
          <Link href="/social" className="credi-home-button credi-home-button-primary">Ir al Muro <ArrowRight aria-hidden="true" /></Link>
          <Link href="/publish" className="credi-home-button credi-home-button-secondary">Crear contenido <Sparkles aria-hidden="true" /></Link>
        </div>
      </section>

      <section className="credi-home-b2b">
        <div className="credi-home-b2b-copy">
          <span className="credi-home-overline">Comercio entre empresas</span>
          <h2>Mercado B2B y Mayoristas</h2>
          <p>Compra, vende y presenta tus lotes con contenido multimedia. Conecta con proveedores y empresas para continuar cada oportunidad comercial dentro de Credi.</p>
          <Link href="/b2b" className="credi-home-button credi-home-button-primary">Explorar mercado B2B <ArrowRight aria-hidden="true" /></Link>
        </div>
        <div className="credi-home-b2b-art" aria-hidden="true"><Building2 /><Store /><Globe2 /></div>
      </section>

      <footer className="credi-home-footer">
        <div><BadgeCheck aria-hidden="true" /><span>Controles de confianza</span></div>
        <div><ShieldCheck aria-hidden="true" /><span>Seguridad integrada</span></div>
        <div><Zap aria-hidden="true" /><span>Experiencia conectada</span></div>
        <p>Descubre. Conecta. Haz comercio.</p>
      </footer>
    </main>
  );
}
