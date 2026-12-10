import { MongoLogo } from './MongoLogo';
import { LanguageSelect } from '../i18n/LanguageSelect';
import { PrivacyPreferencesLink } from '../consent/PrivacyPreferencesLink';
import afterMongoDiagram from '../../docs/screenshots/after-mongodb-diagram.png';
import aiMigrationArtifacts from '../../docs/screenshots/ai-migration-artifacts.png';
import beforeSqlDiagram from '../../docs/screenshots/before-sql-diagram.png';
import pipelineProgress from '../../docs/screenshots/pipeline-progress.png';

type Feature = {
  title: string;
  description: string;
  icon: string;
};

const FEATURES: Feature[] = [
  {
    title: 'RAG-Powered Design',
    description:
      'Uses retrieval-augmented generation over MongoDB design patterns and workload telemetry to produce optimal schema transformations.',
    icon: '🧠',
  },
  {
    title: 'Pattern-Aware ETL',
    description:
      'Parallel extraction with up to 8 workers, non-overlapping key ranges, and idempotent upserts for safe, resumable migrations.',
    icon: '⚡',
  },
  {
    title: '13 Languages',
    description:
      'Generate typed, concurrency-safe repositories for Node.js, Python, Go, Java, Rust, C#, and 7 more MongoDB drivers.',
    icon: '📦',
  },
  {
    title: 'Visual Studio',
    description:
      'Interactive ER diagrams, before/after views, transformation summaries, and cost projections in a MongoDB-branded web UI.',
    icon: '🎨',
  },
  {
    title: 'Self-Improving',
    description:
      'Logs migration outcomes and writes lessons back into memory so later runs avoid past mistakes.',
    icon: '📈',
  },
  {
    title: '20+ SQL Dialects',
    description:
      'Import from PostgreSQL, MySQL, Oracle, SQL Server, SQLite, and more via DDL paste, file upload, or live connection.',
    icon: '🔌',
  },
];

type LandingPageProps = {
  onSignIn: () => void;
};

export function LandingPage({ onSignIn }: LandingPageProps) {
  return (
    <div className="landing-page">
      <header className="landing-header">
        <div className="landing-header__inner">
          <MongoLogo />
          <nav className="landing-nav">
            <a href="https://github.com/7erry/hvyMETL" target="_blank" rel="noopener noreferrer">
              GitHub
            </a>
            <a href="/help">Docs</a>
            <a href="/terms">Terms</a>
            <button type="button" className="primary" onClick={onSignIn}>
              Sign In
            </button>
          </nav>
        </div>
      </header>

      <main className="landing-main">
        <section className="landing-hero">
          <h1>
            SQL to MongoDB
            <br />
            <span className="accent">Migration Studio</span>
          </h1>
          <p className="landing-hero__tagline">
            RAG-driven schema transformation, pattern-aware parallel ETL, and typed repository
            generation for MongoDB Atlas.
          </p>
          <div className="landing-hero__actions">
            <button type="button" className="primary large" onClick={onSignIn}>
              Get Started
            </button>
            <a
              href="https://github.com/7erry/hvyMETL"
              className="link-button large"
              target="_blank"
              rel="noopener noreferrer"
            >
              View on GitHub
            </a>
          </div>
        </section>

        <section className="landing-screenshots">
          <div className="landing-screenshot-pair">
            <figure>
              <img
                src={beforeSqlDiagram}
                alt="Before: SQL ER diagram showing relational tables"
                loading="lazy"
              />
              <figcaption>Before — SQL relational schema</figcaption>
            </figure>
            <figure>
              <img
                src={afterMongoDiagram}
                alt="After: MongoDB collections with embedded documents"
                loading="lazy"
              />
              <figcaption>After — MongoDB collections with patterns applied</figcaption>
            </figure>
          </div>
        </section>

        <section className="landing-features">
          <h2>Key Features</h2>
          <div className="landing-features__grid">
            {FEATURES.map((feature) => (
              <article key={feature.title} className="landing-feature-card">
                <span className="landing-feature-card__icon">{feature.icon}</span>
                <h3>{feature.title}</h3>
                <p>{feature.description}</p>
              </article>
            ))}
          </div>
        </section>

        <section className="landing-artifacts">
          <div className="landing-artifacts__content">
            <h2>Migration Artifacts</h2>
            <p>
              Export a complete migration package: JSON migration plan, design report, RAG-grounded
              prompts for Cursor/LLM workflows, and typed repositories in your language of choice.
            </p>
            <ul>
              <li>
                <strong>migration-plan.json</strong> — Collection schemas, indexes, embeds, and
                transforms
              </li>
              <li>
                <strong>design-report.md</strong> — Human-readable rationale for every pattern
                decision
              </li>
              <li>
                <strong>RAG prompts</strong> — Schema architect, ETL generator, and repository layer
                prompts
              </li>
              <li>
                <strong>Typed repositories</strong> — C, C++, C#, Go, Java, Kotlin, Node.js, PHP,
                Python, Ruby, Rust, Scala, Swift
              </li>
            </ul>
          </div>
          <figure className="landing-artifacts__screenshot">
            <img
              src={aiMigrationArtifacts}
              alt="AI migration artifacts view showing generated prompts and plans"
              loading="lazy"
            />
          </figure>
        </section>

        <section className="landing-pipeline">
          <figure className="landing-pipeline__screenshot">
            <img
              src={pipelineProgress}
              alt="Pipeline execution progress showing design, ETL, and import stages"
              loading="lazy"
            />
          </figure>
          <div className="landing-pipeline__content">
            <h2>End-to-End Pipeline</h2>
            <p>
              Run the full migration from the studio: design, mock CSV generation, parallel ETL
              extraction, and csvToAtlas import — all in one click.
            </p>
            <ol>
              <li>Import your SQL schema (paste DDL, upload SQLite, or connect live)</li>
              <li>Select a workload profile (catalog, IoT, CMS, ledger, and more)</li>
              <li>Review the AI-generated MongoDB schema design</li>
              <li>Run the pipeline to extract, transform, and load into Atlas</li>
              <li>Generate repositories and deploy</li>
            </ol>
          </div>
        </section>

        <section className="landing-cta">
          <h2>Ready to migrate?</h2>
          <p>
            Try hvyMETL Studio for free. Import your schema, explore the design, and export
            migration artifacts — no credit card required.
          </p>
          <div className="landing-cta__actions">
            <button type="button" className="primary large" onClick={onSignIn}>
              Sign In to Get Started
            </button>
            <a href="/help" className="link-button">
              Read the Documentation
            </a>
          </div>
        </section>
      </main>

      <footer className="landing-footer">
        <div className="landing-footer__inner">
          <div className="landing-footer__links">
            <a href="https://github.com/7erry/hvyMETL" target="_blank" rel="noopener noreferrer">
              GitHub
            </a>
            <a href="/help">Documentation</a>
            <a href="/terms">Terms</a>
            <a href="/architecture">Architecture</a>
            <PrivacyPreferencesLink />
          </div>
          <div className="landing-footer__meta">
            <LanguageSelect />
            <p>
              hvyMETL is an independent community project. Not affiliated with MongoDB, Inc.
            </p>
          </div>
        </div>
      </footer>
    </div>
  );
}
