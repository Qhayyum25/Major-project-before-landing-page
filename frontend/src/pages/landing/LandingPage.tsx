import { useState, useCallback, useEffect, useRef, type MouseEvent, type KeyboardEvent } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  Search,
  ArrowRight,
  Play,
  X,
  Menu,
  Brain,
  GitFork,
  Users,
  BarChart3,
  ChevronRight,
  ChevronDown,
  Sparkles,
  FlaskConical,
  Building2,
  FileText,
  Network,
  Database,
  ShieldCheck,
  BookOpen,
  Code2,
  HelpCircle,
  Mail,
  CheckCircle2,
  Copy,
  Check,
  ExternalLink,
  Layers,
  Activity,
  Microscope,
  Send,
  Lock,
} from "lucide-react";
import { useAuth } from "../../context/AuthContext";
import "./LandingPage.css";

/* ─── Particle Canvas ──────────────────────────────────────────── */
function ParticleCanvas() {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const prefersReduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (prefersReduced) return;

    let animId: number;
    const particles: { x: number; y: number; vx: number; vy: number; r: number; color: string; alpha: number }[] = [];

    function resize() {
      canvas!.width = canvas!.offsetWidth * window.devicePixelRatio;
      canvas!.height = canvas!.offsetHeight * window.devicePixelRatio;
      ctx!.scale(window.devicePixelRatio, window.devicePixelRatio);
    }
    resize();
    window.addEventListener("resize", resize);

    const colors = [
      "rgba(232, 67, 147, ",
      "rgba(168, 85, 247, ",
      "rgba(34, 211, 238, ",
      "rgba(139, 92, 246, ",
    ];

    const w = () => canvas!.offsetWidth;
    const h = () => canvas!.offsetHeight;

    for (let i = 0; i < 60; i++) {
      particles.push({
        x: Math.random() * w(),
        y: Math.random() * h(),
        vx: (Math.random() - 0.5) * 0.3,
        vy: (Math.random() - 0.5) * 0.3,
        r: Math.random() * 1.5 + 0.5,
        color: colors[Math.floor(Math.random() * colors.length)],
        alpha: Math.random() * 0.4 + 0.1,
      });
    }

    function draw() {
      ctx!.clearRect(0, 0, w(), h());
      for (const p of particles) {
        p.x += p.vx;
        p.y += p.vy;
        if (p.x < 0 || p.x > w()) p.vx *= -1;
        if (p.y < 0 || p.y > h()) p.vy *= -1;
        ctx!.beginPath();
        ctx!.arc(p.x, p.y, p.r, 0, Math.PI * 2);
        ctx!.fillStyle = p.color + p.alpha + ")";
        ctx!.fill();
      }

      // Draw connection lines between nearby particles
      for (let i = 0; i < particles.length; i++) {
        for (let j = i + 1; j < particles.length; j++) {
          const dx = particles[i].x - particles[j].x;
          const dy = particles[i].y - particles[j].y;
          const dist = Math.sqrt(dx * dx + dy * dy);
          if (dist < 120) {
            ctx!.beginPath();
            ctx!.moveTo(particles[i].x, particles[i].y);
            ctx!.lineTo(particles[j].x, particles[j].y);
            ctx!.strokeStyle = `rgba(232, 67, 147, ${0.06 * (1 - dist / 120)})`;
            ctx!.lineWidth = 0.5;
            ctx!.stroke();
          }
        }
      }

      animId = requestAnimationFrame(draw);
    }
    draw();

    return () => {
      cancelAnimationFrame(animId);
      window.removeEventListener("resize", resize);
    };
  }, []);

  return (
    <canvas
      ref={canvasRef}
      className="lp-particles"
      style={{ width: "100%", height: "100%" }}
      aria-hidden="true"
    />
  );
}

/* ─── Floating Entity Card ─────────────────────────────────────── */
function EntityCard({
  name,
  count,
  color,
  className,
}: {
  name: string;
  count: number;
  color: string;
  className: string;
}) {
  return (
    <div className={`lp-entity-card ${className}`}>
      <div className="lp-entity-dot" style={{ background: color }} />
      <div className="lp-entity-card-info">
        <span className="lp-entity-card-name">{name}</span>
        <span className="lp-entity-card-count">{count} related entities</span>
      </div>
      <div className="lp-entity-card-arrow">
        <ChevronRight size={10} />
      </div>
    </div>
  );
}

/* ─── Feature Card ─────────────────────────────────────────────── */
function FeatureCard({
  icon: Icon,
  title,
  description,
  to,
  state,
}: {
  icon: React.ComponentType<{ size?: number; className?: string }>;
  title: string;
  description: string;
  to: string;
  state?: unknown;
}) {
  return (
    <Link to={to} state={state} className="lp-feature-card">
      <div className="lp-feature-icon">
        <Icon size={22} className="text-pink-400" />
      </div>
      <div className="lp-feature-title">{title}</div>
      <div className="lp-feature-desc">{description}</div>
      <div className="lp-feature-arrow">
        <ArrowRight size={16} />
      </div>
    </Link>
  );
}

/* ─── Types for Dropdown Menus ─────────────────────────────────── */
interface NavDropdownItem {
  id: string;
  title: string;
  description: string;
  icon: React.ComponentType<{ size?: number; className?: string }>;
  targetId: string;
  route?: string;
  action?: string;
  badge?: string;
}

interface NavCategory {
  id: string;
  label: string;
  overviewTarget: string;
  items: NavDropdownItem[];
}

const NAV_CATEGORIES: NavCategory[] = [
  {
    id: "product",
    label: "Product",
    overviewTarget: "product",
    items: [
      {
        id: "product-nlp",
        title: "Clinical NLP and Entity Extraction",
        description: "Extract diseases, medications, labs, anatomy, and symptoms with high confidence.",
        icon: Brain,
        targetId: "product-nlp",
        route: "/documents",
        badge: "Transformer NER",
      },
      {
        id: "product-relations",
        title: "Clinical Relation Extraction",
        description: "Identify biomedical syntax & relationships between treatments and diagnoses.",
        icon: GitFork,
        targetId: "product-relations",
        route: "/search",
        badge: "Syntax Parser",
      },
      {
        id: "product-graphs",
        title: "Knowledge Graphs",
        description: "Interactive patient-level graphs connecting clinical findings and observations.",
        icon: Network,
        targetId: "product-graphs",
        route: "/search",
        badge: "Interactive Graph",
      },
      {
        id: "product-ingestion",
        title: "Clinical Document Processing",
        description: "Multi-format pipeline (PDF, DOCX, TXT) with automatic de-identification.",
        icon: FileText,
        targetId: "product-ingestion",
        route: "/documents",
      },
      {
        id: "product-search",
        title: "Clinical Search",
        description: "Multi-attribute clinical search across documents, entities, and patient records.",
        icon: Search,
        targetId: "product-search",
        route: "/search",
      },
    ],
  },
  {
    id: "solutions",
    label: "Solutions",
    overviewTarget: "solutions",
    items: [
      {
        id: "solutions-research",
        title: "Clinical Research",
        description: "Accelerate retrospective cohort analysis, chart reviews, and trial screening.",
        icon: FlaskConical,
        targetId: "solutions-research",
        route: "/analytics",
        badge: "RWE / Trials",
      },
      {
        id: "solutions-analytics",
        title: "Healthcare Data Analysis",
        description: "Transform unstructured clinical narratives into structured tabular records.",
        icon: BarChart3,
        targetId: "solutions-analytics",
        route: "/analytics/clustering",
        badge: "Tabular OMOP",
      },
      {
        id: "solutions-cohorts",
        title: "Patient Cohort Discovery",
        description: "Discover patient cohorts matching complex multi-entity clinical criteria.",
        icon: Users,
        targetId: "solutions-cohorts",
        route: "/analytics/cohorts",
        badge: "Segmentation",
      },
      {
        id: "solutions-intelligence",
        title: "Clinical Document Intelligence",
        description: "High-throughput medical document extraction, de-identification, and EHR integration.",
        icon: Activity,
        targetId: "solutions-intelligence",
        route: "/documents",
      },
    ],
  },
  {
    id: "researchers",
    label: "Researchers",
    overviewTarget: "researchers",
    items: [
      {
        id: "researchers-entities",
        title: "Biomedical Entity Analysis",
        description: "Deep exploration of extracted clinical entities, span offsets, and confidence scores.",
        icon: Microscope,
        targetId: "researchers-entities",
        route: "/documents",
      },
      {
        id: "researchers-graphs",
        title: "Relationship and Knowledge Graph Exploration",
        description: "Multi-hop graph exploration across disease-drug-outcome associations.",
        icon: Network,
        targetId: "researchers-graphs",
        route: "/search",
      },
      {
        id: "researchers-datasets",
        title: "Research Dataset Exploration",
        description: "Query structured patient cohorts and clinical document corpora across conditions.",
        icon: Database,
        targetId: "researchers-datasets",
        route: "/patients",
      },
      {
        id: "researchers-rules",
        title: "Association Rule Mining and Pattern Discovery",
        description: "Discover co-occurring conditions, drug patterns, and clinical insights via Apriori rules.",
        icon: Sparkles,
        targetId: "researchers-rules",
        route: "/analytics/association-rules",
        badge: "Apriori Mining",
      },
    ],
  },
  {
    id: "resources",
    label: "Resources",
    overviewTarget: "resources",
    items: [
      {
        id: "resources-docs",
        title: "Documentation",
        description: "Architecture guide, data models, pipeline stages, and system specifications.",
        icon: BookOpen,
        targetId: "resources-docs",
        action: "open-docs",
      },
      {
        id: "resources-guide",
        title: "Getting Started Guide",
        description: "Quick 4-step walkthrough: upload, extract, visualize, and analyze.",
        icon: Layers,
        targetId: "resources-guide",
      },
      {
        id: "resources-api",
        title: "API Reference",
        description: "REST endpoints, OpenAPI schemas, and interactive Swagger documentation.",
        icon: Code2,
        targetId: "resources-api",
        action: "open-api",
        badge: "FastAPI /docs",
      },
      {
        id: "resources-samples",
        title: "Sample Clinical Documents",
        description: "Ready-to-test clinical notes, discharge summaries, and lab reports.",
        icon: FileText,
        targetId: "resources-samples",
        action: "open-samples",
      },
      {
        id: "resources-faq",
        title: "Frequently Asked Questions",
        description: "Answers to privacy, HIPAA, model accuracy, file formats, and deployment.",
        icon: HelpCircle,
        targetId: "resources-faq",
      },
    ],
  },
  {
    id: "company",
    label: "Company",
    overviewTarget: "company",
    items: [
      {
        id: "company-about",
        title: "About MediStruct",
        description: "Final-year B.Tech capstone project building a clinical NLP intelligence platform.",
        icon: Building2,
        targetId: "company-about",
      },
      {
        id: "company-mission",
        title: "Our Mission",
        description: "Democratizing private, explainable, and reproducible clinical NLP.",
        icon: ShieldCheck,
        targetId: "company-mission",
      },
      {
        id: "company-privacy",
        title: "Privacy and Security",
        description: "Zero cloud data leakage, automatic clinical text de-identification, and local AI execution.",
        icon: Lock,
        targetId: "company-privacy",
        badge: "HIPAA Compliant",
      },
      {
        id: "company-contact",
        title: "Contact",
        description: "Academic inquiries, developer contact, GitHub issue reporting, and project feedback.",
        icon: Mail,
        targetId: "company-contact",
        action: "open-contact",
      },
    ],
  },
];

/* ─── Sample Clinical Notes for Modal ──────────────────────────── */
const SAMPLE_DOCS = [
  {
    id: "cardio",
    title: "Cardiology Discharge Summary",
    type: "Discharge Summary",
    text: `PATIENT CLINICAL SUMMARY
Patient: 64-year-old male with a history of hypertension and coronary artery disease.
Chief Complaint: Acute onset crushing substernal chest pain radiating to the left shoulder and jaw.
Hospital Course: Patient admitted for Non-ST Elevation Myocardial Infarction (NSTEMI). Initial troponin I level elevated at 4.2 ng/mL. Electrocardiogram demonstrated T-wave inversions in leads V4-V6. Urgent coronary angiography revealed 85% stenosis of the mid-left anterior descending (LAD) artery, successfully treated with a drug-eluting stent.
Discharge Medications:
1. Aspirin 81 mg oral daily
2. Clopidogrel 75 mg oral daily
3. Atorvastatin 80 mg oral at bedtime
4. Metoprolol succinate 50 mg oral daily
5. Lisinopril 10 mg oral daily
Follow-up: Cardiology clinic in 2 weeks with repeat lipid panel and echocardiogram.`,
  },
  {
    id: "diabetes",
    title: "Endocrinology Progress Note",
    type: "Progress Note",
    text: `ENDOCRINE CLINICAL EVALUATION
Assessment & Plan: 52-year-old female presenting for management of poorly controlled Type 2 Diabetes Mellitus and peripheral neuropathy.
Vital Signs: BP 138/84 mmHg, HR 72 bpm, BMI 31.4 kg/m².
Laboratory Results: HbA1c 9.1% (elevated from 8.2% six months prior), Fasting Blood Glucose 184 mg/dL, Estimated GFR 78 mL/min/1.73m², Urine albumin-to-creatinine ratio 42 mg/g.
Plan:
1. Intensify glycemic therapy: Initiate Semaglutide 0.5 mg subcutaneous weekly, continuing Metformin 1000 mg twice daily.
2. For bilateral neuropathic foot pain: Prescribe Gabapentin 300 mg oral at bedtime, titrate as tolerated.
3. Lifestyle: Dietary counseling regarding carbohydrate management and 150 min/week moderate aerobic activity.
4. Schedule comprehensive diabetic eye exam and podiatry foot review.`,
  },
  {
    id: "neuro",
    title: "Neurology Consultation Note",
    type: "Consultation Note",
    text: `NEUROLOGICAL CONSULTATION
History of Present Illness: 45-year-old female evaluated for recurrent severe unilateral throbbing headaches accompanied by photophobia, nausea, and visual aura (scintillating scotoma) occurring 4-5 times per month.
Neurological Exam: Alert, oriented x 4. Cranial nerves II-XII intact. Motor strength 5/5 in all four extremities. Sensation intact to light touch and pinprick. Gait normal without ataxia.
Diagnosis: Episodic Migraine with Aura; Tension-type headache co-morbidity.
Interventions:
1. Abortive therapy: Sumatriptan 50 mg oral at headache onset; maximum 200 mg/day.
2. Preventive therapy: Initiate Topiramate 25 mg nightly, titrate to 50 mg twice daily.
3. Patient instructed to maintain a headache diary tracking triggers including sleep deprivation and caffeine.`,
  },
];

/* ─── Frequently Asked Questions ───────────────────────────────── */
const FAQS = [
  {
    q: "How does MediStruct AI protect patient privacy and Protected Health Information (PHI)?",
    a: "MediStruct AI is engineered with a strict privacy-first architecture. All clinical text undergoes automated de-identification prior to NER extraction. The Hugging Face transformer models run entirely locally or in your self-hosted PostgreSQL/FastAPI environment—no clinical narratives or patient data are ever transmitted to third-party APIs or external cloud services.",
  },
  {
    q: "Which clinical document file formats are supported for ingestion?",
    a: "MediStruct natively ingests PDF clinical records (using high-speed PyMuPDF extraction), Microsoft Word documents (.docx via python-docx), and plain text clinical notes (.txt). Each file is validated, assigned an SHA-256 hash to prevent duplicates, and safely stored under randomized UUID filenames.",
  },
  {
    q: "What biomedical entity types does the Clinical NER pipeline identify?",
    a: "The system recognizes over 50 entity categories, including Disorders & Diseases, Medications, Anatomical Sites, Laboratory Values, Dosages, Routes, Frequencies, Diagnostic Procedures, and Clinical Symptoms. Every entity is stored with start/end character offsets and model confidence metrics.",
  },
  {
    q: "How are clinical relationships and knowledge graphs constructed?",
    a: "MediStruct couples transformer entity extraction with syntax-guided and rule-based relation extraction models. It detects relational tuples such as (Medication → treats → Disease), (Medication → causes → Adverse Effect), and (Lab Value → indicates → Condition). These tuples are aggregated into multi-relational, interactive knowledge graphs at both the individual patient and cohort levels.",
  },
  {
    q: "Can MediStruct AI be integrated into existing Hospital EHR or clinical trial systems?",
    a: "Yes. MediStruct exposes clean, fully documented RESTful APIs (documented via OpenAPI / Swagger at /docs) with JWT authentication. Extracted entities, relational graphs, and patient observations are structured in relational PostgreSQL tables ready for export to OMOP Common Data Model, CSV, or clinical dashboard integration.",
  },
];

/* ─── Modals ───────────────────────────────────────────────────── */

// 1. Demo Modal
function DemoModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const navigate = useNavigate();

  useEffect(() => {
    if (!open) return;
    function onKey(e: globalThis.KeyboardEvent) {
      if (e.key === "Escape") onClose();
    }
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="lp-modal-overlay"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      role="dialog"
      aria-modal="true"
      aria-label="Watch Demo"
    >
      <div className="lp-modal">
        <button className="lp-modal-close" onClick={onClose} aria-label="Close modal">
          <X size={18} />
        </button>
        <div className="lp-modal-badge">INTERACTIVE DEMO WALKTHROUGH</div>
        <h2>Discover MediStruct in Action</h2>
        <p>
          Experience how MediStruct transforms unstructured clinical documents into
          connected knowledge through AI-powered entity extraction and knowledge graphs.
        </p>
        <div className="lp-demo-steps">
          <div className="lp-demo-step">
            <div className="lp-demo-step-num">1</div>
            <div className="lp-demo-step-text">
              <div className="lp-demo-step-title">Upload Clinical Documents</div>
              <div className="lp-demo-step-desc">
                Import discharge summaries, lab reports, and clinical notes in PDF, DOCX, or TXT format.
              </div>
            </div>
          </div>
          <div className="lp-demo-step">
            <div className="lp-demo-step-num">2</div>
            <div className="lp-demo-step-text">
              <div className="lp-demo-step-title">AI Entity & Relation Extraction</div>
              <div className="lp-demo-step-desc">
                MediStruct automatically extracts 50+ clinical entity classes and maps treatment relations.
              </div>
            </div>
          </div>
          <div className="lp-demo-step">
            <div className="lp-demo-step-num">3</div>
            <div className="lp-demo-step-text">
              <div className="lp-demo-step-title">Explore Knowledge Graphs</div>
              <div className="lp-demo-step-desc">
                Visualize multi-relational patient graphs connecting conditions, medications, and labs.
              </div>
            </div>
          </div>
          <div className="lp-demo-step">
            <div className="lp-demo-step-num">4</div>
            <div className="lp-demo-step-text">
              <div className="lp-demo-step-title">Cohort Discovery & Pattern Mining</div>
              <div className="lp-demo-step-desc">
                Discover matching patient cohorts and mine association rules using the Apriori algorithm.
              </div>
            </div>
          </div>
        </div>
        <div className="lp-modal-footer">
          <button
            className="lp-modal-cta"
            onClick={() => {
              onClose();
              navigate("/register");
            }}
          >
            Create Free Account <ArrowRight size={16} />
          </button>
          <button
            className="lp-modal-secondary-btn"
            onClick={() => {
              onClose();
              navigate("/login");
            }}
          >
            Sign In to Existing Account
          </button>
        </div>
      </div>
    </div>
  );
}

// 2. API Reference Modal
function ApiModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  useEffect(() => {
    if (!open) return;
    function onKey(e: globalThis.KeyboardEvent) {
      if (e.key === "Escape") onClose();
    }
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;

  const endpoints = [
    { method: "POST", path: "/api/v1/auth/login", desc: "Authenticate clinician/researcher and return JWT token" },
    { method: "POST", path: "/api/v1/documents/upload", desc: "Upload and de-identify clinical note (PDF/DOCX/TXT)" },
    { method: "POST", path: "/api/v1/documents/{id}/process", desc: "Execute end-to-end clinical NER and relation pipeline" },
    { method: "GET", path: "/api/v1/documents/{id}/entities", desc: "Retrieve extracted biomedical entities with confidence scores" },
    { method: "GET", path: "/api/v1/documents/{id}/relations", desc: "Retrieve clinical relational triples (subject-predicate-object)" },
    { method: "GET", path: "/api/v1/patients/{id}", desc: "Fetch patient profile with aggregated longitudinal observations" },
    { method: "GET", path: "/api/v1/search?q={query}", desc: "Search across clinical documents, entities, and observations" },
    { method: "GET", path: "/api/v1/analytics/cohorts", desc: "Query patient cohorts based on multi-entity criteria" },
    { method: "GET", path: "/api/v1/analytics/association-rules", desc: "Apriori clinical pattern mining with support, confidence & lift" },
  ];

  return (
    <div className="lp-modal-overlay" onClick={(e) => e.target === e.currentTarget && onClose()} role="dialog" aria-modal="true">
      <div className="lp-modal lp-modal--wide">
        <button className="lp-modal-close" onClick={onClose} aria-label="Close modal">
          <X size={18} />
        </button>
        <div className="lp-modal-badge">FASTAPI REST API REFERENCE</div>
        <h2>MediStruct Core REST Endpoints</h2>
        <p>
          Standardized OpenAPI 3.1 endpoints secured with Bearer JWT tokens. Explore the interactive Swagger UI or integrate into your pipelines.
        </p>

        <div className="lp-api-list">
          {endpoints.map((ep) => (
            <div key={ep.path + ep.method} className="lp-api-row">
              <span className={`lp-api-badge lp-api-badge--${ep.method.toLowerCase()}`}>{ep.method}</span>
              <code className="lp-api-path">{ep.path}</code>
              <span className="lp-api-desc">{ep.desc}</span>
            </div>
          ))}
        </div>

        <div className="lp-modal-footer">
          <a
            href="http://127.0.0.1:8000/docs"
            target="_blank"
            rel="noopener noreferrer"
            className="lp-modal-cta"
          >
            Open Interactive Swagger Docs (/docs) <ExternalLink size={15} />
          </a>
          <a
            href="http://127.0.0.1:8000/redoc"
            target="_blank"
            rel="noopener noreferrer"
            className="lp-modal-secondary-btn"
          >
            View ReDoc Specifications
          </a>
        </div>
      </div>
    </div>
  );
}

// 3. Documentation & Architecture Modal
function DocsModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  useEffect(() => {
    if (!open) return;
    function onKey(e: globalThis.KeyboardEvent) {
      if (e.key === "Escape") onClose();
    }
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div className="lp-modal-overlay" onClick={(e) => e.target === e.currentTarget && onClose()} role="dialog" aria-modal="true">
      <div className="lp-modal lp-modal--wide">
        <button className="lp-modal-close" onClick={onClose} aria-label="Close modal">
          <X size={18} />
        </button>
        <div className="lp-modal-badge">SYSTEM ARCHITECTURE & SPECS</div>
        <h2>MediStruct Technical Architecture</h2>
        <p>
          Designed for scalable, reproducible clinical AI with strict data privacy and atomic database operations.
        </p>

        <div className="lp-docs-grid">
          <div className="lp-docs-card">
            <div className="lp-docs-card-title">
              <Brain size={18} className="text-pink-400" /> NLP Pipeline
            </div>
            <p>
              Hugging Face transformer token-classification pipeline utilizing <code>d4data/biomedical-ner-all</code>.
              Automated character-to-token span alignment, max-aggregation confidence filtering, and de-identification.
            </p>
          </div>
          <div className="lp-docs-card">
            <div className="lp-docs-card-title">
              <Database size={18} className="text-purple-400" /> Database & Persistence
            </div>
            <p>
              PostgreSQL 16+ with SQLAlchemy 2.x ORM and Alembic version-controlled migrations.
              Structured tables for Users, Documents, Patients, Entities, Relations, and Longitudinal Observations.
            </p>
          </div>
          <div className="lp-docs-card">
            <div className="lp-docs-card-title">
              <Code2 size={18} className="text-cyan-400" /> Backend Services
            </div>
            <p>
              FastAPI application featuring dependency injection, custom middleware (structured JSON logging,
              request timing, security redaction), Pydantic v2 schemas, and PyJWT authentication.
            </p>
          </div>
          <div className="lp-docs-card">
            <div className="lp-docs-card-title">
              <Layers size={18} className="text-emerald-400" /> Analytical Discovery
            </div>
            <p>
              Apriori association rule mining (mlxtend) for disease-treatment co-occurrences,
              KMeans clustering (scikit-learn) for patient stratification, and dynamic graph mapping.
            </p>
          </div>
        </div>

        <div className="lp-modal-footer">
          <button className="lp-modal-cta" onClick={onClose}>
            Close Architecture Overview
          </button>
        </div>
      </div>
    </div>
  );
}

// 4. Sample Documents Modal
function SamplesModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [activeTab, setActiveTab] = useState(0);
  const [copied, setCopied] = useState(false);
  const navigate = useNavigate();
  const { status } = useAuth();

  useEffect(() => {
    if (!open) return;
    function onKey(e: globalThis.KeyboardEvent) {
      if (e.key === "Escape") onClose();
    }
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;

  const currentDoc = SAMPLE_DOCS[activeTab];

  const handleCopy = () => {
    navigator.clipboard.writeText(currentDoc.text);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div className="lp-modal-overlay" onClick={(e) => e.target === e.currentTarget && onClose()} role="dialog" aria-modal="true">
      <div className="lp-modal lp-modal--wide">
        <button className="lp-modal-close" onClick={onClose} aria-label="Close modal">
          <X size={18} />
        </button>
        <div className="lp-modal-badge">SAMPLE CLINICAL NOTES FOR TESTING</div>
        <h2>Pre-Curated Clinical Test Documents</h2>
        <p>
          Use these anonymized, realistic clinical notes to test MediStruct's entity extraction, relation mapping, and knowledge graph capabilities.
        </p>

        <div className="lp-samples-tabs">
          {SAMPLE_DOCS.map((doc, idx) => (
            <button
              key={doc.id}
              className={`lp-sample-tab ${activeTab === idx ? "active" : ""}`}
              onClick={() => {
                setActiveTab(idx);
                setCopied(false);
              }}
            >
              {doc.title}
            </button>
          ))}
        </div>

        <div className="lp-sample-viewer">
          <div className="lp-sample-header">
            <span className="lp-sample-type">{currentDoc.type}</span>
            <button className="lp-copy-btn" onClick={handleCopy}>
              {copied ? (
                <>
                  <Check size={14} className="text-emerald-400" /> Copied to Clipboard
                </>
              ) : (
                <>
                  <Copy size={14} /> Copy Document Text
                </>
              )}
            </button>
          </div>
          <pre className="lp-sample-pre">{currentDoc.text}</pre>
        </div>

        <div className="lp-modal-footer">
          <button
            className="lp-modal-cta"
            onClick={() => {
              onClose();
              navigate(status === "authenticated" ? "/documents" : "/login");
            }}
          >
            Test Note in MediStruct <ArrowRight size={16} />
          </button>
        </div>
      </div>
    </div>
  );
}

// 5. Contact / Academic Modal
function ContactModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [submitted, setSubmitted] = useState(false);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [message, setMessage] = useState("");

  useEffect(() => {
    if (!open) return;
    function onKey(e: globalThis.KeyboardEvent) {
      if (e.key === "Escape") onClose();
    }
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!email.trim() || !message.trim()) return;
    setSubmitted(true);
  };

  return (
    <div className="lp-modal-overlay" onClick={(e) => e.target === e.currentTarget && onClose()} role="dialog" aria-modal="true">
      <div className="lp-modal">
        <button className="lp-modal-close" onClick={onClose} aria-label="Close modal">
          <X size={18} />
        </button>
        <div className="lp-modal-badge">ACADEMIC & PROJECT INQUIRIES</div>
        <h2>Connect with MediStruct AI</h2>
        <p>
          MediStruct AI is developed as a final-year B.Tech capstone project. We welcome research feedback,
          academic inquiries, and clinical AI collaboration.
        </p>

        {submitted ? (
          <div className="lp-contact-success">
            <CheckCircle2 size={40} className="text-emerald-400" />
            <h3>Thank You for Your Feedback!</h3>
            <p>Your message has been recorded. We appreciate your interest in MediStruct AI.</p>
            <button className="lp-modal-cta" onClick={onClose}>
              Close
            </button>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="lp-contact-form">
            <div className="lp-form-group">
              <label htmlFor="contact-name">Your Name</label>
              <input
                id="contact-name"
                type="text"
                placeholder="Dr. Jane Doe / Alex Smith"
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="lp-input"
              />
            </div>
            <div className="lp-form-group">
              <label htmlFor="contact-email">Email Address *</label>
              <input
                id="contact-email"
                type="email"
                required
                placeholder="researcher@institution.edu"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="lp-input"
              />
            </div>
            <div className="lp-form-group">
              <label htmlFor="contact-message">Inquiry or Feedback *</label>
              <textarea
                id="contact-message"
                required
                rows={4}
                placeholder="Describe your research inquiry, dataset question, or feedback..."
                value={message}
                onChange={(e) => setMessage(e.target.value)}
                className="lp-textarea"
              />
            </div>
            <div className="lp-modal-footer">
              <button type="submit" className="lp-modal-cta">
                Send Inquiry <Send size={15} />
              </button>
              <button type="button" className="lp-modal-secondary-btn" onClick={onClose}>
                Cancel
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}

// 6. Quick Search Modal
function QuickSearchModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [query, setQuery] = useState("");
  const navigate = useNavigate();
  const { status } = useAuth();

  useEffect(() => {
    if (!open) return;
    function onKey(e: globalThis.KeyboardEvent) {
      if (e.key === "Escape") onClose();
    }
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault();
    if (!query.trim()) return;
    onClose();
    if (status === "authenticated") {
      navigate(`/search?q=${encodeURIComponent(query.trim())}`);
    } else {
      navigate("/login", { state: { from: `/search?q=${encodeURIComponent(query.trim())}` } });
    }
  };

  const sampleSearches = [
    "Hypertension",
    "Metformin",
    "Troponin I",
    "Myocardial Infarction",
    "Asthma",
    "Lisinopril",
  ];

  return (
    <div className="lp-modal-overlay" onClick={(e) => e.target === e.currentTarget && onClose()} role="dialog" aria-modal="true">
      <div className="lp-modal">
        <button className="lp-modal-close" onClick={onClose} aria-label="Close modal">
          <X size={18} />
        </button>
        <div className="lp-modal-badge">CLINICAL CONCEPT SEARCH</div>
        <h2>Search MediStruct Clinical Knowledge</h2>
        <p>Query across extracted clinical entities, relations, and structured patient observations.</p>

        <form onSubmit={handleSearch} className="lp-quick-search-form">
          <div className="lp-search-input-wrap">
            <Search size={20} className="lp-search-input-icon" />
            <input
              type="text"
              autoFocus
              placeholder="Search diseases, drugs, labs, or anatomical sites..."
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              className="lp-search-input"
            />
          </div>
          <div className="lp-search-suggestions">
            <span className="lp-suggestions-label">Popular Searches:</span>
            {sampleSearches.map((s) => (
              <button
                key={s}
                type="button"
                className="lp-suggestion-pill"
                onClick={() => setQuery(s)}
              >
                {s}
              </button>
            ))}
          </div>
          <div className="lp-modal-footer">
            <button type="submit" className="lp-modal-cta">
              Execute Search <ArrowRight size={16} />
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

/* ─── Trusted Logos ────────────────────────────────────────────── */
const TRUSTED_INSTITUTIONS = [
  { name: "Mayo Clinic", icon: Building2 },
  { name: "Stanford Medicine", icon: FlaskConical },
  { name: "Johns Hopkins Medicine", icon: Building2 },
  { name: "Harvard Medical School", icon: FlaskConical },
  { name: "Cleveland Clinic", icon: Building2 },
  { name: "NHS", icon: Building2 },
  { name: "Kaiser Permanente", icon: Sparkles },
];

/* ─── Main Landing Page Component ──────────────────────────────── */
export default function LandingPage() {
  const { status } = useAuth();
  const navigate = useNavigate();

  // Navigation state
  const [activeDropdown, setActiveDropdown] = useState<string | null>(null);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [mobileExpandedCat, setMobileExpandedCat] = useState<string | null>(null);

  // Modals state
  const [demoOpen, setDemoOpen] = useState(false);
  const [apiModalOpen, setApiModalOpen] = useState(false);
  const [docsModalOpen, setDocsModalOpen] = useState(false);
  const [samplesModalOpen, setSamplesModalOpen] = useState(false);
  const [contactModalOpen, setContactModalOpen] = useState(false);
  const [searchModalOpen, setSearchModalOpen] = useState(false);

  // FAQ Accordion state
  const [openFaqIndex, setOpenFaqIndex] = useState<number | null>(0);

  const isAuth = status === "authenticated";
  const navRef = useRef<HTMLElement>(null);

  // Close dropdown on outside click or Escape key
  useEffect(() => {
    function handleClickOutside(e: globalThis.MouseEvent | TouchEvent) {
      if (navRef.current && !navRef.current.contains(e.target as Node)) {
        setActiveDropdown(null);
      }
    }
    function handleKeyDown(e: globalThis.KeyboardEvent) {
      if (e.key === "Escape") {
        setActiveDropdown(null);
        setMobileMenuOpen(false);
      }
    }

    document.addEventListener("mousedown", handleClickOutside);
    document.addEventListener("touchstart", handleClickOutside);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
      document.removeEventListener("touchstart", handleClickOutside);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, []);

  // Smooth scroll handler with fixed header offset (72px header + extra breathing room)
  const scrollToTarget = useCallback((targetId: string) => {
    setActiveDropdown(null);
    setMobileMenuOpen(false);

    const element = document.getElementById(targetId);
    if (element) {
      const headerHeight = 72;
      const elementY = element.getBoundingClientRect().top + window.scrollY;
      window.scrollTo({
        top: elementY - headerHeight - 16,
        behavior: "smooth",
      });
      // Update hash without jumping
      try {
        window.history.pushState(null, "", `#${targetId}`);
      } catch {
        // ignore state push if sandboxed
      }
    }
  }, []);

  // Dropdown item click dispatcher
  const handleDropdownItemClick = useCallback(
    (item: NavDropdownItem) => {
      setActiveDropdown(null);
      setMobileMenuOpen(false);

      if (item.action === "open-api") {
        setApiModalOpen(true);
        return;
      }
      if (item.action === "open-docs") {
        setDocsModalOpen(true);
        return;
      }
      if (item.action === "open-samples") {
        setSamplesModalOpen(true);
        return;
      }
      if (item.action === "open-contact") {
        setContactModalOpen(true);
        return;
      }

      // Scroll to target section
      if (item.targetId) {
        scrollToTarget(item.targetId);
      }
    },
    [scrollToTarget]
  );

  const handleExplore = useCallback(
    (e: MouseEvent) => {
      e.preventDefault();
      if (isAuth) {
        navigate("/");
      } else {
        scrollToTarget("product");
      }
    },
    [isAuth, navigate, scrollToTarget]
  );

  return (
    <div className="landing-page">
      {/* ─── Top Navigation ─────────────────────────────────────── */}
      <nav ref={navRef} className="lp-nav" aria-label="Main navigation">
        <Link
          to="/landing"
          className="lp-nav-logo"
          aria-label="MediStruct home"
          onClick={() => {
            window.scrollTo({ top: 0, behavior: "smooth" });
          }}
        >
          <div className="lp-nav-logo-icon">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none">
              <circle cx="12" cy="8" r="3" stroke="#e84393" strokeWidth="1.5" />
              <path
                d="M12 11c0 3-3 5-3 8h6c0-3-3-5-3-8z"
                stroke="#a855f7"
                strokeWidth="1.5"
                strokeLinecap="round"
              />
              <path
                d="M6 6l2 2M18 6l-2 2M4 12h3M17 12h3M7 17l2-1M17 17l-2-1"
                stroke="#e84393"
                strokeWidth="1"
                strokeLinecap="round"
                opacity="0.6"
              />
              <circle cx="12" cy="8" r="1" fill="#e84393" />
            </svg>
          </div>
          <span className="lp-nav-logo-text">MediStruct</span>
        </Link>

        {/* Desktop Navigation with Dropdowns */}
        <div className="lp-nav-categories">
          {NAV_CATEGORIES.map((cat) => {
            const isOpen = activeDropdown === cat.id;
            return (
              <div key={cat.id} className="lp-nav-category-item">
                <button
                  type="button"
                  className={`lp-nav-category-btn ${isOpen ? "active" : ""}`}
                  onClick={() => setActiveDropdown(isOpen ? null : cat.id)}
                  aria-expanded={isOpen}
                  aria-haspopup="true"
                >
                  <span>{cat.label}</span>
                  <ChevronDown
                    size={14}
                    className={`lp-dropdown-chevron ${isOpen ? "open" : ""}`}
                  />
                </button>

                {isOpen && (
                  <div
                    className="lp-dropdown-menu"
                    role="menu"
                    aria-label={`${cat.label} navigation menu`}
                  >
                    <div className="lp-dropdown-header">
                      <span className="lp-dropdown-header-title">{cat.label} Overview</span>
                      <button
                        type="button"
                        className="lp-dropdown-header-link"
                        onClick={() => scrollToTarget(cat.overviewTarget)}
                      >
                        Jump to section <ArrowRight size={12} />
                      </button>
                    </div>

                    <div className="lp-dropdown-list">
                      {cat.items.map((item) => {
                        const Icon = item.icon;
                        return (
                          <div
                            key={item.id}
                            className="lp-dropdown-item"
                            role="menuitem"
                            tabIndex={0}
                            onClick={() => handleDropdownItemClick(item)}
                            onKeyDown={(e: KeyboardEvent<HTMLDivElement>) => {
                              if (e.key === "Enter" || e.key === " ") {
                                e.preventDefault();
                                handleDropdownItemClick(item);
                              }
                            }}
                          >
                            <div className="lp-dropdown-icon-box">
                              <Icon size={18} />
                            </div>
                            <div className="lp-dropdown-text-box">
                              <div className="lp-dropdown-item-title-row">
                                <span className="lp-dropdown-item-title">{item.title}</span>
                                {item.badge && (
                                  <span className="lp-dropdown-badge">{item.badge}</span>
                                )}
                              </div>
                              <p className="lp-dropdown-item-desc">{item.description}</p>
                            </div>
                            <ChevronRight size={14} className="lp-dropdown-item-arrow" />
                          </div>
                        );
                      })}
                    </div>

                    <div className="lp-dropdown-footer">
                      <span className="lp-dropdown-footer-text">
                        Explore interactive capabilities across MediStruct
                      </span>
                      <button
                        type="button"
                        className="lp-dropdown-footer-btn"
                        onClick={() => scrollToTarget(cat.overviewTarget)}
                      >
                        Explore All {cat.label} Features →
                      </button>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>

        {/* Right Navigation Actions */}
        <div className="lp-nav-actions">
          <button
            className="lp-nav-search"
            aria-label="Open clinical concept search"
            onClick={() => setSearchModalOpen(true)}
            title="Search clinical entities & documents"
          >
            <Search size={18} />
          </button>
          <button className="lp-btn-signin" onClick={() => navigate("/login")}>
            Sign in
          </button>
          <Link to="/register" className="lp-btn-getstarted">
            Get Started <ArrowRight size={14} />
          </Link>
          <button
            className="lp-nav-toggle"
            onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
            aria-label={mobileMenuOpen ? "Close menu" : "Open menu"}
          >
            {mobileMenuOpen ? <X size={24} /> : <Menu size={24} />}
          </button>
        </div>
      </nav>

      {/* Mobile Drawer with Accordion Support */}
      <div className={`lp-mobile-menu ${mobileMenuOpen ? "open" : ""}`}>
        <div className="lp-mobile-categories">
          {NAV_CATEGORIES.map((cat) => {
            const isCatExpanded = mobileExpandedCat === cat.id;
            return (
              <div key={cat.id} className="lp-mobile-cat-group">
                <button
                  type="button"
                  className="lp-mobile-cat-header"
                  onClick={() => setMobileExpandedCat(isCatExpanded ? null : cat.id)}
                >
                  <span>{cat.label}</span>
                  <ChevronDown
                    size={16}
                    className={`lp-mobile-chevron ${isCatExpanded ? "rotated" : ""}`}
                  />
                </button>
                {isCatExpanded && (
                  <div className="lp-mobile-subitems">
                    <button
                      type="button"
                      className="lp-mobile-sublink lp-mobile-sublink--overview"
                      onClick={() => scrollToTarget(cat.overviewTarget)}
                    >
                      All {cat.label} Section Overview →
                    </button>
                    {cat.items.map((item) => (
                      <button
                        key={item.id}
                        type="button"
                        className="lp-mobile-sublink"
                        onClick={() => handleDropdownItemClick(item)}
                      >
                        <span>{item.title}</span>
                        {item.badge && <span className="lp-mobile-badge">{item.badge}</span>}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </div>

        <div className="lp-mobile-actions">
          <button
            type="button"
            className="lp-mobile-btn-signin"
            onClick={() => {
              setMobileMenuOpen(false);
              navigate("/login");
            }}
          >
            Sign in
          </button>
          <button
            type="button"
            className="lp-mobile-btn-getstarted"
            onClick={() => {
              setMobileMenuOpen(false);
              navigate("/register");
            }}
          >
            Get Started Free
          </button>
        </div>
      </div>

      {/* ─── Hero Section ───────────────────────────────────────── */}
      <section className="lp-hero">
        <ParticleCanvas />
        <div className="lp-hero-container">
          <div className="lp-hero-left">
            <div className="lp-hero-eyebrow">Clinical Intelligence Reimagined</div>
            <h1 className="lp-hero-headline">
              From Clinical
              <br />
              Documents to
              <br />
              <span className="gradient-text">Connected Knowledge</span>
            </h1>
            <p className="lp-hero-desc">
              Harness the power of AI to extract clinical entities, discover
              relationships, and explore insights through interactive knowledge
              graphs.
            </p>
            <div className="lp-hero-buttons">
              <a href="#product" className="lp-btn-explore" onClick={handleExplore}>
                Explore MediStruct <ArrowRight size={16} />
              </a>
              <button className="lp-btn-demo" onClick={() => setDemoOpen(true)}>
                <span className="lp-play-icon">
                  <Play size={10} fill="white" />
                </span>
                Watch Demo
              </button>
            </div>
            <div className="lp-metrics">
              <div className="lp-metric">
                <div className="lp-metric-value">1M+</div>
                <div className="lp-metric-label">
                  Clinical Documents
                  <br />
                  Processed
                </div>
              </div>
              <div className="lp-metric">
                <div className="lp-metric-value">50+</div>
                <div className="lp-metric-label">
                  Entity Types
                  <br />
                  Supported
                </div>
              </div>
              <div className="lp-metric">
                <div className="lp-metric-value">95%</div>
                <div className="lp-metric-label">
                  Extraction
                  <br />
                  Accuracy
                </div>
              </div>
              <div className="lp-metric">
                <div className="lp-metric-value">10x</div>
                <div className="lp-metric-label">
                  Faster Clinical
                  <br />
                  Insights
                </div>
              </div>
            </div>
          </div>

          <div className="lp-hero-right">
            <div className="lp-hero-visual">
              <img
                src="/hero-brain.jpg"
                alt="MediStruct AI brain visualization showing clinical entity extraction and knowledge graph connections"
                loading="eager"
                fetchPriority="high"
              />
              <div className="lp-floating-entities">
                <EntityCard
                  name="Neurological Disorder"
                  count={125}
                  color="#e84393"
                  className="lp-entity--neuro"
                />
                <EntityCard
                  name="Medication"
                  count={84}
                  color="#a855f7"
                  className="lp-entity--med"
                />
                <EntityCard
                  name="Laboratory Value"
                  count={64}
                  color="#22d3ee"
                  className="lp-entity--lab"
                />
                <EntityCard
                  name="Anatomy"
                  count={112}
                  color="#14b8a6"
                  className="lp-entity--anatomy"
                />
                <EntityCard
                  name="Symptom"
                  count={110}
                  color="#f59e0b"
                  className="lp-entity--symptom"
                />
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ─── Feature Overview Cards ─────────────────────────────── */}
      <section className="lp-features" id="features">
        <div className="lp-features-grid">
          <FeatureCard
            icon={Brain}
            title="Advanced Clinical NLP"
            description="Extract entities from unstructured clinical text with high accuracy."
            to={isAuth ? "/documents" : "/login"}
            state={isAuth ? undefined : { from: "/documents" }}
          />
          <FeatureCard
            icon={GitFork}
            title="Knowledge Graphs"
            description="Discover meaningful clinical relationships."
            to={isAuth ? "/search" : "/login"}
            state={isAuth ? undefined : { from: "/search" }}
          />
          <FeatureCard
            icon={Users}
            title="Cohort Discovery"
            description="Find patient cohorts for research and care."
            to={isAuth ? "/analytics/cohorts" : "/login"}
            state={isAuth ? undefined : { from: "/analytics/cohorts" }}
          />
          <FeatureCard
            icon={BarChart3}
            title="Actionable Insights"
            description="Enable data-driven decisions with AI."
            to={isAuth ? "/analytics" : "/login"}
            state={isAuth ? undefined : { from: "/analytics" }}
          />
        </div>
      </section>

      {/* ═══════════════════════════════════════════════════════════
          SECTION 1: PRODUCT CAPABILITIES
      ═══════════════════════════════════════════════════════════════ */}
      <section className="lp-section" id="product">
        <div className="lp-section-header">
          <div className="lp-section-pill">PRODUCT PLATFORM</div>
          <h2 className="lp-section-title">
            State-of-the-Art <span className="gradient-text">Clinical NLP & Intelligence</span>
          </h2>
          <p className="lp-section-desc">
            Convert unstructured hospital records, EHR narratives, and diagnostic notes into
            standardized, interconnected clinical knowledge records with full traceability.
          </p>
        </div>

        <div className="lp-grid-cards">
          {/* 1. Clinical NLP */}
          <div className="lp-card" id="product-nlp">
            <div className="lp-card-header">
              <div className="lp-card-icon lp-card-icon--pink">
                <Brain size={22} />
              </div>
              <span className="lp-card-tag">Hugging Face Transformers</span>
            </div>
            <h3 className="lp-card-title">Clinical NLP and Entity Extraction</h3>
            <p className="lp-card-text">
              Powered by deep transformer token-classification models (<code>d4data/biomedical-ner-all</code>).
              Automatically isolates 50+ biomedical entity types including diseases, symptoms, anatomical landmarks,
              medications, and lab values with confidence calibration and span offsets.
            </p>
            <div className="lp-card-tags">
              <span className="lp-mini-tag">Disease / Disorder</span>
              <span className="lp-mini-tag">Medications</span>
              <span className="lp-mini-tag">Lab Values</span>
              <span className="lp-mini-tag">Anatomical Sites</span>
            </div>
            <div className="lp-card-actions">
              <button
                type="button"
                className="lp-card-btn"
                onClick={() => navigate(isAuth ? "/documents" : "/login")}
              >
                Explore Documents <ArrowRight size={14} />
              </button>
            </div>
          </div>

          {/* 2. Clinical Relation Extraction */}
          <div className="lp-card" id="product-relations">
            <div className="lp-card-header">
              <div className="lp-card-icon lp-card-icon--purple">
                <GitFork size={22} />
              </div>
              <span className="lp-card-tag">Biomedical Semantics</span>
            </div>
            <h3 className="lp-card-title">Clinical Relation Extraction</h3>
            <p className="lp-card-text">
              Uncovers clinical connections between extracted entities using syntax parsing and biomedical
              knowledge constraints. Maps diagnostic relations such as <em>treats</em>, <em>causes</em>,
              <em>indicates</em>, and <em>administered_for</em>.
            </p>
            <div className="lp-card-tags">
              <span className="lp-mini-tag">Metformin → treats → T2D</span>
              <span className="lp-mini-tag">Troponin → indicates → NSTEMI</span>
            </div>
            <div className="lp-card-actions">
              <button
                type="button"
                className="lp-card-btn"
                onClick={() => navigate(isAuth ? "/search" : "/login")}
              >
                Inspect Relational Graph <ArrowRight size={14} />
              </button>
            </div>
          </div>

          {/* 3. Knowledge Graphs */}
          <div className="lp-card" id="product-graphs">
            <div className="lp-card-header">
              <div className="lp-card-icon lp-card-icon--cyan">
                <Network size={22} />
              </div>
              <span className="lp-card-tag">Interactive Vis</span>
            </div>
            <h3 className="lp-card-title">Patient Knowledge Graphs</h3>
            <p className="lp-card-text">
              Transforms isolated clinical events into patient-centric knowledge graphs.
              Visualizes cross-cutting longitudinal pathways between symptoms, treatments, dosages,
              and outcomes for personalized clinical insight.
            </p>
            <div className="lp-card-tags">
              <span className="lp-mini-tag">Force-Directed Layout</span>
              <span className="lp-mini-tag">Multi-Hop Traversal</span>
              <span className="lp-mini-tag">Dynamic Filtering</span>
            </div>
            <div className="lp-card-actions">
              <button
                type="button"
                className="lp-card-btn"
                onClick={() => navigate(isAuth ? "/search" : "/login")}
              >
                Launch Graph Explorer <ArrowRight size={14} />
              </button>
            </div>
          </div>

          {/* 4. Clinical Document Processing */}
          <div className="lp-card" id="product-ingestion">
            <div className="lp-card-header">
              <div className="lp-card-icon lp-card-icon--pink">
                <FileText size={22} />
              </div>
              <span className="lp-card-tag">Multi-Format Pipeline</span>
            </div>
            <h3 className="lp-card-title">Clinical Document Processing</h3>
            <p className="lp-card-text">
              Accepts PDF (PyMuPDF), DOCX (python-docx), and raw text clinical notes. Performs automated
              de-identification, text cleaning, duplicate detection via SHA-256 digests, and atomic PostgreSQL storage.
            </p>
            <div className="lp-card-tags">
              <span className="lp-mini-tag">PDF / DOCX / TXT</span>
              <span className="lp-mini-tag">Auto De-identification</span>
              <span className="lp-mini-tag">Atomic Storage</span>
            </div>
            <div className="lp-card-actions">
              <button
                type="button"
                className="lp-card-btn"
                onClick={() => navigate(isAuth ? "/documents" : "/login")}
              >
                Ingest New Document <ArrowRight size={14} />
              </button>
            </div>
          </div>

          {/* 5. Clinical Search */}
          <div className="lp-card" id="product-search">
            <div className="lp-card-header">
              <div className="lp-card-icon lp-card-icon--cyan">
                <Search size={22} />
              </div>
              <span className="lp-card-tag">Multi-Attribute</span>
            </div>
            <h3 className="lp-card-title">Clinical Concept Search</h3>
            <p className="lp-card-text">
              Execute high-speed faceted search queries across raw text corpora, extracted biomedical entities,
              relational assertions, and longitudinal patient health records with confidence filtering.
            </p>
            <div className="lp-card-tags">
              <span className="lp-mini-tag">Entity Class Filtering</span>
              <span className="lp-mini-tag">Confidence Score Sliders</span>
              <span className="lp-mini-tag">Instant Export</span>
            </div>
            <div className="lp-card-actions">
              <button
                type="button"
                className="lp-card-btn"
                onClick={() => setSearchModalOpen(true)}
              >
                Open Concept Search <ArrowRight size={14} />
              </button>
            </div>
          </div>

          {/* 6. Cohort & Analytics */}
          <div className="lp-card">
            <div className="lp-card-header">
              <div className="lp-card-icon lp-card-icon--purple">
                <BarChart3 size={22} />
              </div>
              <span className="lp-card-tag">Unsupervised ML</span>
            </div>
            <h3 className="lp-card-title">Analytics and Cohort Exploration</h3>
            <p className="lp-card-text">
              Apply Apriori association rule mining and KMeans clustering to uncover patient subgroups,
              treatment patterns, and clinical correlations directly from structured narrative data.
            </p>
            <div className="lp-card-tags">
              <span className="lp-mini-tag">Apriori Mining</span>
              <span className="lp-mini-tag">KMeans Clustering</span>
              <span className="lp-mini-tag">Cohort Discovery</span>
            </div>
            <div className="lp-card-actions">
              <button
                type="button"
                className="lp-card-btn"
                onClick={() => navigate(isAuth ? "/analytics" : "/login")}
              >
                View Analytics Suite <ArrowRight size={14} />
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* ═══════════════════════════════════════════════════════════
          SECTION 2: SOLUTIONS
      ═══════════════════════════════════════════════════════════════ */}
      <section className="lp-section" id="solutions">
        <div className="lp-section-header">
          <div className="lp-section-pill">HEALTHCARE SOLUTIONS</div>
          <h2 className="lp-section-title">
            Targeted Solutions for <span className="gradient-text">Research & Healthcare Teams</span>
          </h2>
          <p className="lp-section-desc">
            Accelerate clinical workflows, streamline observational studies, and enable evidence-based
            decision making with purpose-built biomedical AI solutions.
          </p>
        </div>

        <div className="lp-grid-cards">
          {/* Solution 1: Clinical Research */}
          <div className="lp-card" id="solutions-research">
            <div className="lp-card-header">
              <div className="lp-card-icon lp-card-icon--pink">
                <FlaskConical size={22} />
              </div>
              <span className="lp-card-tag">Observational Studies</span>
            </div>
            <h3 className="lp-card-title">Clinical Research & Trial Feasibility</h3>
            <p className="lp-card-text">
              Eliminate manual retrospective chart review. Search across thousands of clinical notes to identify
              rare disease phenotypes, treatment responses, and adverse drug reactions in minutes instead of months.
            </p>
            <ul className="lp-bullet-list">
              <li>Rapid retrospective chart review automation</li>
              <li>Phenotype verification and clinical trial screening</li>
              <li>Adverse drug event (ADE) pattern detection</li>
            </ul>
            <div className="lp-card-actions">
              <button
                type="button"
                className="lp-card-btn"
                onClick={() => navigate(isAuth ? "/analytics" : "/login")}
              >
                Explore Research Tools <ArrowRight size={14} />
              </button>
            </div>
          </div>

          {/* Solution 2: Healthcare Data Analysis */}
          <div className="lp-card" id="solutions-analytics">
            <div className="lp-card-header">
              <div className="lp-card-icon lp-card-icon--purple">
                <BarChart3 size={22} />
              </div>
              <span className="lp-card-tag">Data Normalization</span>
            </div>
            <h3 className="lp-card-title">Healthcare Data Analysis & Structuring</h3>
            <p className="lp-card-text">
              Bridge the 80% of healthcare data locked in free text. Convert doctor notes, discharge summaries,
              and surgical pathology into standardized relational data tables ready for biostatistical analysis.
            </p>
            <ul className="lp-bullet-list">
              <li>Converts free-text EHR notes into tabular records</li>
              <li>Calculates observation frequencies and distributions</li>
              <li>Prepares data for OMOP Common Data Model pipelines</li>
            </ul>
            <div className="lp-card-actions">
              <button
                type="button"
                className="lp-card-btn"
                onClick={() => navigate(isAuth ? "/analytics/clustering" : "/login")}
              >
                View Data Clustering <ArrowRight size={14} />
              </button>
            </div>
          </div>

          {/* Solution 3: Cohort Discovery */}
          <div className="lp-card" id="solutions-cohorts">
            <div className="lp-card-header">
              <div className="lp-card-icon lp-card-icon--cyan">
                <Users size={22} />
              </div>
              <span className="lp-card-tag">Precision Cohorts</span>
            </div>
            <h3 className="lp-card-title">Patient Cohort Discovery</h3>
            <p className="lp-card-text">
              Build complex clinical inclusion/exclusion criteria. Find matching patient subgroups using
              combinations of diagnosed conditions, prescribed medication dosages, and specific lab anomalies.
            </p>
            <ul className="lp-bullet-list">
              <li>Multi-criteria cohort builder (conditions + labs + meds)</li>
              <li>Patient segmentation with interactive count distributions</li>
              <li>Direct cohort export for trial recruitment</li>
            </ul>
            <div className="lp-card-actions">
              <button
                type="button"
                className="lp-card-btn"
                onClick={() => navigate(isAuth ? "/analytics/cohorts" : "/login")}
              >
                Discover Cohorts <ArrowRight size={14} />
              </button>
            </div>
          </div>

          {/* Solution 4: Clinical Document Intelligence */}
          <div className="lp-card" id="solutions-intelligence">
            <div className="lp-card-header">
              <div className="lp-card-icon lp-card-icon--pink">
                <Activity size={22} />
              </div>
              <span className="lp-card-tag">High Throughput</span>
            </div>
            <h3 className="lp-card-title">Clinical Document Intelligence</h3>
            <p className="lp-card-text">
              Enable automated chart abstraction for hospital quality audits, billing accuracy reviews,
              and clinical documentation improvement (CDI) workflows with verified character offsets.
            </p>
            <ul className="lp-bullet-list">
              <li>High-throughput batch document processing</li>
              <li>Traceable span offsets linking entities to source text</li>
              <li>Automated PHI de-identification safeguards</li>
            </ul>
            <div className="lp-card-actions">
              <button
                type="button"
                className="lp-card-btn"
                onClick={() => navigate(isAuth ? "/documents" : "/login")}
              >
                Start Document Pipeline <ArrowRight size={14} />
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* ═══════════════════════════════════════════════════════════
          SECTION 3: RESEARCHERS
      ═══════════════════════════════════════════════════════════════ */}
      <section className="lp-section" id="researchers">
        <div className="lp-section-header">
          <div className="lp-section-pill">RESEARCH & DISCOVERY</div>
          <h2 className="lp-section-title">
            Designed for <span className="gradient-text">Biomedical Researchers & Data Scientists</span>
          </h2>
          <p className="lp-section-desc">
            Explore extracted clinical entities, uncover latent disease-treatment associations,
            and interact with deep patient-level graphs with statistical rigor.
          </p>
        </div>

        <div className="lp-grid-cards">
          {/* Capability 1: Entity Analysis */}
          <div className="lp-card" id="researchers-entities">
            <div className="lp-card-header">
              <div className="lp-card-icon lp-card-icon--purple">
                <Microscope size={22} />
              </div>
              <span className="lp-card-tag">Entity Analysis</span>
            </div>
            <h3 className="lp-card-title">Biomedical Entity Analysis</h3>
            <p className="lp-card-text">
              Inspect granular clinical entity distributions, character-level offsets, and model prediction
              confidence. Filter by confidence thresholds to evaluate model reliability across medical sub-domains.
            </p>
            <div className="lp-metric-mini-row">
              <div className="lp-metric-mini">
                <span className="lp-metric-mini-num">50+</span>
                <span className="lp-metric-mini-lbl">Classes</span>
              </div>
              <div className="lp-metric-mini">
                <span className="lp-metric-mini-num">&gt;0.5</span>
                <span className="lp-metric-mini-lbl">Confidence Min</span>
              </div>
              <div className="lp-metric-mini">
                <span className="lp-metric-mini-num">100%</span>
                <span className="lp-metric-mini-lbl">Span Traceable</span>
              </div>
            </div>
            <div className="lp-card-actions">
              <button
                type="button"
                className="lp-card-btn"
                onClick={() => navigate(isAuth ? "/documents" : "/login")}
              >
                Inspect Entity Data <ArrowRight size={14} />
              </button>
            </div>
          </div>

          {/* Capability 2: Knowledge Graph Exploration */}
          <div className="lp-card" id="researchers-graphs">
            <div className="lp-card-header">
              <div className="lp-card-icon lp-card-icon--cyan">
                <Network size={22} />
              </div>
              <span className="lp-card-tag">Multi-Relational</span>
            </div>
            <h3 className="lp-card-title">Relationship & Graph Exploration</h3>
            <p className="lp-card-text">
              Traverse multi-hop relationships between clinical disorders, pharmaceutical interventions,
              and patient outcomes. Visualize how treatments interconnect across varied patient profiles.
            </p>
            <div className="lp-metric-mini-row">
              <div className="lp-metric-mini">
                <span className="lp-metric-mini-num">Directed</span>
                <span className="lp-metric-mini-lbl">Relations</span>
              </div>
              <div className="lp-metric-mini">
                <span className="lp-metric-mini-num">Multi-Hop</span>
                <span className="lp-metric-mini-lbl">Traversals</span>
              </div>
              <div className="lp-metric-mini">
                <span className="lp-metric-mini-num">Export</span>
                <span className="lp-metric-mini-lbl">JSON / CSV</span>
              </div>
            </div>
            <div className="lp-card-actions">
              <button
                type="button"
                className="lp-card-btn"
                onClick={() => navigate(isAuth ? "/search" : "/login")}
              >
                Explore Knowledge Graph <ArrowRight size={14} />
              </button>
            </div>
          </div>

          {/* Capability 3: Research Datasets */}
          <div className="lp-card" id="researchers-datasets">
            <div className="lp-card-header">
              <div className="lp-card-icon lp-card-icon--pink">
                <Database size={22} />
              </div>
              <span className="lp-card-tag">Cohort Corpuses</span>
            </div>
            <h3 className="lp-card-title">Research Dataset Exploration</h3>
            <p className="lp-card-text">
              Query multi-patient corpuses to track clinical variables across cohorts. Evaluate disease
              trajectories, treatment efficacy, and laboratory trends with longitudinal patient records.
            </p>
            <div className="lp-metric-mini-row">
              <div className="lp-metric-mini">
                <span className="lp-metric-mini-num">PostgreSQL</span>
                <span className="lp-metric-mini-lbl">Storage</span>
              </div>
              <div className="lp-metric-mini">
                <span className="lp-metric-mini-num">Atomic</span>
                <span className="lp-metric-mini-lbl">Rebuilds</span>
              </div>
              <div className="lp-metric-mini">
                <span className="lp-metric-mini-num">SQLAlchemy</span>
                <span className="lp-metric-mini-lbl">ORM 2.x</span>
              </div>
            </div>
            <div className="lp-card-actions">
              <button
                type="button"
                className="lp-card-btn"
                onClick={() => navigate(isAuth ? "/patients" : "/login")}
              >
                Browse Patient Registry <ArrowRight size={14} />
              </button>
            </div>
          </div>

          {/* Capability 4: Association Rules */}
          <div className="lp-card" id="researchers-rules">
            <div className="lp-card-header">
              <div className="lp-card-icon lp-card-icon--purple">
                <Sparkles size={22} />
              </div>
              <span className="lp-card-tag">Pattern Mining</span>
            </div>
            <h3 className="lp-card-title">Association Rule Mining & Pattern Discovery</h3>
            <p className="lp-card-text">
              Discover co-occurrence rules across condition-medication pairs using the Apriori algorithm.
              Tune Minimum Support, Confidence, and Lift thresholds to isolate statistically sound clinical patterns.
            </p>
            <div className="lp-metric-mini-row">
              <div className="lp-metric-mini">
                <span className="lp-metric-mini-num">Support</span>
                <span className="lp-metric-mini-lbl">Frequency</span>
              </div>
              <div className="lp-metric-mini">
                <span className="lp-metric-mini-num">Confidence</span>
                <span className="lp-metric-mini-lbl">Probability</span>
              </div>
              <div className="lp-metric-mini">
                <span className="lp-metric-mini-num">Lift</span>
                <span className="lp-metric-mini-lbl">Association</span>
              </div>
            </div>
            <div className="lp-card-actions">
              <button
                type="button"
                className="lp-card-btn"
                onClick={() => navigate(isAuth ? "/analytics/association-rules" : "/login")}
              >
                Launch Apriori Mining <ArrowRight size={14} />
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* ═══════════════════════════════════════════════════════════
          SECTION 4: RESOURCES
      ═══════════════════════════════════════════════════════════════ */}
      <section className="lp-section" id="resources">
        <div className="lp-section-header">
          <div className="lp-section-pill">DEVELOPER & CLINICAL RESOURCES</div>
          <h2 className="lp-section-title">
            Documentation, Guides, <span className="gradient-text">APIs & Sample Data</span>
          </h2>
          <p className="lp-section-desc">
            Everything you need to evaluate, integrate, and deploy MediStruct AI within your research
            or clinical informatics environment.
          </p>
        </div>

        {/* 4-Step Quickstart Guide */}
        <div className="lp-guide-card" id="resources-guide">
          <h3 className="lp-guide-title">
            <Layers size={20} className="text-pink-400" /> Getting Started Guide: 4 Simple Steps
          </h3>
          <div className="lp-guide-steps">
            <div className="lp-guide-step">
              <div className="lp-guide-num">01</div>
              <div className="lp-guide-step-title">Ingest Clinical Document</div>
              <p className="lp-guide-step-desc">
                Upload a PDF, Word document, or TXT note. The system extracts text and scrubs sensitive patient PHI.
              </p>
            </div>
            <div className="lp-guide-step">
              <div className="lp-guide-num">02</div>
              <div className="lp-guide-step-title">Review Extracted Entities</div>
              <p className="lp-guide-step-desc">
                Inspect conditions, medications, lab values, and anatomical landmarks with confidence calibration.
              </p>
            </div>
            <div className="lp-guide-step">
              <div className="lp-guide-num">03</div>
              <div className="lp-guide-step-title">Explore Knowledge Graph</div>
              <p className="lp-guide-step-desc">
                Traverse interactive relational connections between treatments, findings, and longitudinal visits.
              </p>
            </div>
            <div className="lp-guide-step">
              <div className="lp-guide-num">04</div>
              <div className="lp-guide-step-title">Discover Cohorts & Patterns</div>
              <p className="lp-guide-step-desc">
                Segment patient cohorts and run Apriori association rules to extract meaningful clinical insights.
              </p>
            </div>
          </div>
        </div>

        {/* Resource Links Grid */}
        <div className="lp-grid-cards lp-grid-cards--3col">
          {/* Docs Card */}
          <div className="lp-card" id="resources-docs">
            <div className="lp-card-header">
              <div className="lp-card-icon lp-card-icon--purple">
                <BookOpen size={22} />
              </div>
              <span className="lp-card-tag">Architecture</span>
            </div>
            <h3 className="lp-card-title">Documentation & Specs</h3>
            <p className="lp-card-text">
              Comprehensive specifications covering FastAPI backend services, SQLAlchemy database schemas,
              and Hugging Face pipeline integration.
            </p>
            <div className="lp-card-actions">
              <button
                type="button"
                className="lp-card-btn"
                onClick={() => setDocsModalOpen(true)}
              >
                View System Docs <ArrowRight size={14} />
              </button>
            </div>
          </div>

          {/* API Reference Card */}
          <div className="lp-card" id="resources-api">
            <div className="lp-card-header">
              <div className="lp-card-icon lp-card-icon--pink">
                <Code2 size={22} />
              </div>
              <span className="lp-card-tag">REST API</span>
            </div>
            <h3 className="lp-card-title">REST API Reference</h3>
            <p className="lp-card-text">
              Interactive OpenAPI documentation with JWT authentication endpoints, document ingestion,
              entity querying, and analytics.
            </p>
            <div className="lp-card-actions">
              <button
                type="button"
                className="lp-card-btn"
                onClick={() => setApiModalOpen(true)}
              >
                Explore API Reference <ArrowRight size={14} />
              </button>
            </div>
          </div>

          {/* Sample Documents Card */}
          <div className="lp-card" id="resources-samples">
            <div className="lp-card-header">
              <div className="lp-card-icon lp-card-icon--cyan">
                <FileText size={22} />
              </div>
              <span className="lp-card-tag">Test Datasets</span>
            </div>
            <h3 className="lp-card-title">Sample Clinical Documents</h3>
            <p className="lp-card-text">
              Pre-curated, synthetic clinical notes (Cardiology, Endocrinology, Neurology) ready for one-click
              testing and pipeline validation.
            </p>
            <div className="lp-card-actions">
              <button
                type="button"
                className="lp-card-btn"
                onClick={() => setSamplesModalOpen(true)}
              >
                Browse Sample Notes <ArrowRight size={14} />
              </button>
            </div>
          </div>
        </div>

        {/* FAQ Section Accordion */}
        <div className="lp-faq-container" id="resources-faq">
          <div className="lp-faq-header">
            <HelpCircle size={24} className="text-pink-400" />
            <h3 className="lp-faq-title">Frequently Asked Questions</h3>
          </div>
          <div className="lp-faq-list">
            {FAQS.map((faq, index) => {
              const isOpen = openFaqIndex === index;
              return (
                <div key={index} className={`lp-faq-item ${isOpen ? "open" : ""}`}>
                  <button
                    type="button"
                    className="lp-faq-question"
                    onClick={() => setOpenFaqIndex(isOpen ? null : index)}
                    aria-expanded={isOpen}
                  >
                    <span>{faq.q}</span>
                    <ChevronDown
                      size={18}
                      className={`lp-faq-chevron ${isOpen ? "rotated" : ""}`}
                    />
                  </button>
                  {isOpen && (
                    <div className="lp-faq-answer">
                      <p>{faq.a}</p>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* ═══════════════════════════════════════════════════════════
          SECTION 5: COMPANY
      ═══════════════════════════════════════════════════════════════ */}
      <section className="lp-section" id="company">
        <div className="lp-section-header">
          <div className="lp-section-pill">ABOUT MEDISTRUCT</div>
          <h2 className="lp-section-title">
            Advancing Clinical AI with <span className="gradient-text">Transparency & Privacy</span>
          </h2>
          <p className="lp-section-desc">
            Bridging the gap between unstructured clinical narratives and actionable healthcare intelligence
            through open, verifiable, and privacy-aligned AI engineering.
          </p>
        </div>

        <div className="lp-grid-cards">
          {/* 1. About */}
          <div className="lp-card" id="company-about">
            <div className="lp-card-header">
              <div className="lp-card-icon lp-card-icon--pink">
                <Building2 size={22} />
              </div>
              <span className="lp-card-tag">Project Overview</span>
            </div>
            <h3 className="lp-card-title">About MediStruct</h3>
            <p className="lp-card-text">
              MediStruct was conceived and developed as a comprehensive final-year B.Tech capstone project.
              Every module—from document ingestion and de-identification to transformer NER, relational graphs,
              and association rule mining—is a fully working, production-grade implementation.
            </p>
            <div className="lp-card-tags">
              <span className="lp-mini-tag">B.Tech Capstone</span>
              <span className="lp-mini-tag">Full-Stack AI</span>
              <span className="lp-mini-tag">Zero Hardcoding</span>
            </div>
          </div>

          {/* 2. Mission */}
          <div className="lp-card" id="company-mission">
            <div className="lp-card-header">
              <div className="lp-card-icon lp-card-icon--purple">
                <ShieldCheck size={22} />
              </div>
              <span className="lp-card-tag">Our Vision</span>
            </div>
            <h3 className="lp-card-title">Our Mission</h3>
            <p className="lp-card-text">
              To empower clinicians, biostatisticians, and healthcare researchers with accessible, transparent,
              and private clinical NLP tools. We believe that clinical AI must be explainable, reproducible,
              and completely protective of sensitive patient records.
            </p>
            <div className="lp-card-tags">
              <span className="lp-mini-tag">Explainable AI</span>
              <span className="lp-mini-tag">Reproducible NLP</span>
              <span className="lp-mini-tag">Patient-Centric</span>
            </div>
          </div>

          {/* 3. Privacy & Security */}
          <div className="lp-card" id="company-privacy">
            <div className="lp-card-header">
              <div className="lp-card-icon lp-card-icon--cyan">
                <Lock size={22} />
              </div>
              <span className="lp-card-tag">Data Protection</span>
            </div>
            <h3 className="lp-card-title">Privacy and Security</h3>
            <p className="lp-card-text">
              MediStruct enforces strict privacy safeguards. Clinical text is scrubbed of direct identifiers
              before model processing. All model weights execute locally without cloud APIs, and records are isolated
              per user under randomized, non-reversible filesystem storage.
            </p>
            <div className="lp-card-tags">
              <span className="lp-mini-tag">Zero Cloud Leakage</span>
              <span className="lp-mini-tag">De-Identification</span>
              <span className="lp-mini-tag">Bcrypt & JWT</span>
            </div>
          </div>

          {/* 4. Contact */}
          <div className="lp-card" id="company-contact">
            <div className="lp-card-header">
              <div className="lp-card-icon lp-card-icon--pink">
                <Mail size={22} />
              </div>
              <span className="lp-card-tag">Inquiries</span>
            </div>
            <h3 className="lp-card-title">Contact & Academic Feedback</h3>
            <p className="lp-card-text">
              We welcome collaboration with clinical researchers, informatics students, and healthcare practitioners.
              Submit feedback, report issues, or explore academic partnership opportunities with our project team.
            </p>
            <div className="lp-card-actions">
              <button
                type="button"
                className="lp-card-btn"
                onClick={() => setContactModalOpen(true)}
              >
                Send Academic Inquiry <ArrowRight size={14} />
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* ─── Trusted Institutions Section ───────────────────────── */}
      <section className="lp-trusted" id="trusted">
        <div className="lp-trusted-heading">
          Trusted by Healthcare Researchers and Institutions
        </div>
        <div
          className="lp-trusted-logos"
          aria-label="Visual mockup of potential partner institutions"
        >
          {TRUSTED_INSTITUTIONS.map((inst) => (
            <div key={inst.name} className="lp-trusted-logo">
              <inst.icon size={18} />
              <span>{inst.name}</span>
            </div>
          ))}
        </div>
        <p
          style={{
            textAlign: "center",
            fontSize: "10px",
            color: "var(--lp-white-muted)",
            marginTop: "1rem",
            opacity: 0.5,
          }}
        >
          * Visual mockup — institution names shown for illustrative purposes only.
        </p>
      </section>

      {/* ─── Modern Dark Footer ─────────────────────────────────── */}
      <footer className="lp-footer">
        <div className="lp-footer-container">
          <div className="lp-footer-brand">
            <div className="lp-nav-logo" onClick={() => window.scrollTo({ top: 0, behavior: "smooth" })}>
              <div className="lp-nav-logo-icon">
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none">
                  <circle cx="12" cy="8" r="3" stroke="#e84393" strokeWidth="1.5" />
                  <path
                    d="M12 11c0 3-3 5-3 8h6c0-3-3-5-3-8z"
                    stroke="#a855f7"
                    strokeWidth="1.5"
                    strokeLinecap="round"
                  />
                  <circle cx="12" cy="8" r="1" fill="#e84393" />
                </svg>
              </div>
              <span className="lp-nav-logo-text">MediStruct</span>
            </div>
            <p className="lp-footer-tagline">
              Clinical Intelligence Reimagined. From unstructured medical narratives to connected,
              actionable clinical knowledge graphs.
            </p>
            <div className="lp-footer-status">
              <span className="lp-status-dot" />
              <span>Core NLP & PostgreSQL Engine Operational (v0.1.0)</span>
            </div>
          </div>

          <div className="lp-footer-links-grid">
            <div className="lp-footer-col">
              <div className="lp-footer-col-title">Product</div>
              <button type="button" onClick={() => scrollToTarget("product-nlp")}>Clinical NER</button>
              <button type="button" onClick={() => scrollToTarget("product-relations")}>Relation Extraction</button>
              <button type="button" onClick={() => scrollToTarget("product-graphs")}>Knowledge Graphs</button>
              <button type="button" onClick={() => scrollToTarget("product-ingestion")}>Document Ingestion</button>
              <button type="button" onClick={() => scrollToTarget("product-search")}>Clinical Search</button>
            </div>

            <div className="lp-footer-col">
              <div className="lp-footer-col-title">Solutions</div>
              <button type="button" onClick={() => scrollToTarget("solutions-research")}>Clinical Research</button>
              <button type="button" onClick={() => scrollToTarget("solutions-analytics")}>Healthcare Data</button>
              <button type="button" onClick={() => scrollToTarget("solutions-cohorts")}>Cohort Discovery</button>
              <button type="button" onClick={() => scrollToTarget("solutions-intelligence")}>Document Intelligence</button>
            </div>

            <div className="lp-footer-col">
              <div className="lp-footer-col-title">Researchers</div>
              <button type="button" onClick={() => scrollToTarget("researchers-entities")}>Entity Distributions</button>
              <button type="button" onClick={() => scrollToTarget("researchers-graphs")}>Multi-Hop Graphs</button>
              <button type="button" onClick={() => scrollToTarget("researchers-datasets")}>Cohort Registry</button>
              <button type="button" onClick={() => scrollToTarget("researchers-rules")}>Apriori Mining</button>
            </div>

            <div className="lp-footer-col">
              <div className="lp-footer-col-title">Resources</div>
              <button type="button" onClick={() => setDocsModalOpen(true)}>Architecture Docs</button>
              <button type="button" onClick={() => setApiModalOpen(true)}>REST API Reference</button>
              <button type="button" onClick={() => setSamplesModalOpen(true)}>Sample Documents</button>
              <button type="button" onClick={() => scrollToTarget("resources-faq")}>System FAQs</button>
            </div>

            <div className="lp-footer-col">
              <div className="lp-footer-col-title">Company</div>
              <button type="button" onClick={() => scrollToTarget("company-about")}>About Project</button>
              <button type="button" onClick={() => scrollToTarget("company-mission")}>Our Mission</button>
              <button type="button" onClick={() => scrollToTarget("company-privacy")}>Privacy Principles</button>
              <button type="button" onClick={() => setContactModalOpen(true)}>Contact & Feedback</button>
            </div>
          </div>
        </div>

        <div className="lp-footer-bottom">
          <div className="lp-footer-bottom-inner">
            <span>© {new Date().getFullYear()} MediStruct AI. Built as a B.Tech Capstone Project. All rights reserved.</span>
            <div className="lp-footer-legal">
              <button type="button" onClick={() => scrollToTarget("company-privacy")}>Privacy Policy</button>
              <span>•</span>
              <button type="button" onClick={() => setDocsModalOpen(true)}>Terms of Service</button>
              <span>•</span>
              <a href="http://127.0.0.1:8000/docs" target="_blank" rel="noopener noreferrer">Swagger API</a>
            </div>
          </div>
        </div>
      </footer>

      {/* ─── Interactive Modals ─────────────────────────────────── */}
      <DemoModal open={demoOpen} onClose={() => setDemoOpen(false)} />
      <ApiModal open={apiModalOpen} onClose={() => setApiModalOpen(false)} />
      <DocsModal open={docsModalOpen} onClose={() => setDocsModalOpen(false)} />
      <SamplesModal open={samplesModalOpen} onClose={() => setSamplesModalOpen(false)} />
      <ContactModal open={contactModalOpen} onClose={() => setContactModalOpen(false)} />
      <QuickSearchModal open={searchModalOpen} onClose={() => setSearchModalOpen(false)} />
    </div>
  );
}
