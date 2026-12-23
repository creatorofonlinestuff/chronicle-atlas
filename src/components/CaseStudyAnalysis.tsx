import { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  BookOpen,
  Clock3,
  ExternalLink,
  ImageOff,
  Landmark,
  Link2,
  MapPin,
  Quote,
  RefreshCw,
  Send,
  Sparkles,
} from 'lucide-react';
import type { CaseStudy, CaseStudyTheme } from '../data/caseStudies';
import {
  THEME_META,
  formatHistoricalSpan,
  formatHistoricalYear,
} from '../data/caseStudies';
import type { KnowledgeDossier } from '../lib/historicalKnowledge';
import { parseWikidataTime } from '../lib/historicalKnowledge';
import { askHistorian, type HistorianAnswer } from '../lib/historian';
import type { Locale } from '../i18n';
import { translate } from '../i18n';
import { historicalNameFor } from '../lib/placeNames';
import { Tabs, TabsContent, TabsList, TabsTrigger } from './ui/tabs';

type AnalysisTab = 'causes' | 'consequences' | 'historiography' | 'meanwhile';

interface CaseStudyAnalysisProps {
  study: CaseStudy;
  studies: CaseStudy[];
  dossier: KnowledgeDossier | null;
  dossierLoading: boolean;
  onFetchDossier: () => void;
  onOpenStudy: (id: string) => void;
  onFly: (study: CaseStudy) => void;
  onBack: () => void;
  online: boolean;
  locale?: Locale;
}

const EVIDENCE_LABEL: Record<CaseStudy['historiography']['primary']['kind'], string> = {
  quote: 'Primary quotation',
  artifact: 'Material / epigraphic evidence',
  summary: 'Source summary',
};

function ThemeDots({ themes }: { themes: CaseStudyTheme[] }) {
  return (
    <span className="case-theme-dots" aria-label={`Themes: ${themes.map((theme) => THEME_META[theme].short).join(', ')}`}>
      {themes.map((theme) => (
        <span key={theme} className="case-theme-dot" style={{ background: THEME_META[theme].color }} title={THEME_META[theme].label} />
      ))}
    </span>
  );
}

export function CaseStudyAnalysis(props: CaseStudyAnalysisProps) {
  const { study, studies } = props;
  const [tab, setTab] = useState<AnalysisTab>('causes');
  const [question, setQuestion] = useState('');
  const [answer, setAnswer] = useState<HistorianAnswer | null>(null);
  const [busy, setBusy] = useState(false);
  const [imageFailed, setImageFailed] = useState(false);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    setTab('causes');
    setAnswer(null);
    setQuestion('');
    setImageFailed(false);
    setCopied(false);
  }, [study.id]);

  useEffect(() => {
    setImageFailed(false);
  }, [props.dossier?.commons?.url]);

  const nameHistory = useMemo(
    () => historicalNameFor(study.coord.lon, study.coord.lat, study.span.anchor),
    [study],
  );

  const related = useMemo(
    () => studies.filter((entry) => study.meanwhile.some((note) => note.caseStudyId === entry.id)),
    [studies, study],
  );

  const ask = async (value: string) => {
    const q = value.trim();
    if (!q || busy) return;
    setBusy(true);
    setQuestion(q);
    const result = await askHistorian(study, q, studies, { online: props.online, locale: props.locale });
    setAnswer(result);
    setBusy(false);
  };

  const copyCitation = () => {
    const citation = `${study.title}. Chronicle Atlas case study ${study.order} (${formatHistoricalSpan(study.span)}).`;
    void navigator.clipboard?.writeText(citation).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 2200);
    });
  };

  const wikidataInception = parseWikidataTime(props.dossier?.wikidata?.inception);
  const wikidataDissolution = parseWikidataTime(props.dossier?.wikidata?.dissolution);

  return (
    <article className="case-analysis" aria-label={`Case study ${study.order}: ${study.title}`}>
      <header className="case-analysis-head">
        <button type="button" className="case-back" onClick={props.onBack}>
          <ArrowLeft size={12} strokeWidth={1.8} aria-hidden /> All case studies
        </button>
        <p className="kicker">
          Case {String(study.order).padStart(2, '0')} · {formatHistoricalSpan(study.span)} · {study.region}
        </p>
        <h2>{study.title}</h2>
        <p className="case-subtitle">{study.subtitle}</p>
        <div className="case-meta-row">
          <ThemeDots themes={study.themes} />
          <span className="case-polity">
            <Landmark size={10} strokeWidth={1.8} aria-hidden /> {study.polity.name}
          </span>
          <span className="case-coord num">
            <MapPin size={10} strokeWidth={1.8} aria-hidden /> {study.coord.lat.toFixed(2)}°, {study.coord.lon.toFixed(2)}°
          </span>
        </div>
        <div className="case-place-strip">
          <span>
            <b>{study.place.historical}</b>
            <i aria-hidden>→</i>
            {study.place.modern}
          </span>
          {nameHistory && (
            <span className="case-name-history" title={nameHistory.note}>
              <Clock3 size={10} strokeWidth={1.8} aria-hidden /> In {formatHistoricalYear(study.span.anchor)}: <b>{nameHistory.name}</b>
            </span>
          )}
        </div>
        <div className="case-analysis-actions">
          <button type="button" className="secondary-button" onClick={() => props.onFly(study)}>
            <MapPin size={11} strokeWidth={1.8} aria-hidden /> Show on map
          </button>
          <button type="button" className="secondary-button" onClick={copyCitation}>
            <Quote size={11} strokeWidth={1.8} aria-hidden /> {copied ? 'Citation copied' : 'Copy citation'}
          </button>
          <a className="secondary-button" href={study.links.wikipedia ? `https://en.wikipedia.org/wiki/${encodeURIComponent(study.links.wikipedia.replace(/ /g, '_'))}` : '#case-sources'} target="_blank" rel="noreferrer">
            <ExternalLink size={11} strokeWidth={1.8} aria-hidden /> Reference
          </a>
        </div>
      </header>

      <p className="case-overview">{study.overview}</p>

      <Tabs value={tab} onValueChange={(value) => setTab(value as AnalysisTab)} className="case-tabs">
        <TabsList aria-label="Case study analysis">
          <TabsTrigger value="causes">Causes</TabsTrigger>
          <TabsTrigger value="consequences">Consequences</TabsTrigger>
          <TabsTrigger value="historiography">Historiography</TabsTrigger>
          <TabsTrigger value="meanwhile">Meanwhile</TabsTrigger>
        </TabsList>

        <TabsContent value="causes">
          <div className="case-section">
            <h3>Structural causes</h3>
            <ol className="case-list-numbered">
              {study.causes.structural.map((cause) => (
                <li key={cause}>{cause}</li>
              ))}
            </ol>
            <div className="case-trigger">
              <span className="kicker">Immediate trigger</span>
              <p>{study.causes.trigger}</p>
            </div>
          </div>
        </TabsContent>

        <TabsContent value="consequences">
          <div className="case-section">
            <h3>First-order outcomes</h3>
            <ul className="case-list-bullets">
              {study.consequences.firstOrder.map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ul>
            <h3>Second-order ripples</h3>
            <ul className="case-list-bullets long">
              {study.consequences.secondOrder.map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ul>
          </div>
        </TabsContent>

        <TabsContent value="historiography">
          <div className="case-section">
            <div className="case-evidence">
              <span className="kicker">{EVIDENCE_LABEL[study.historiography.primary.kind]}</span>
              <p className="case-evidence-quote">{study.historiography.primary.excerpt}</p>
              <cite>{study.historiography.primary.citation}</cite>
            </div>
            <h3>Competing interpretations</h3>
            <div className="case-interpretations">
              {study.historiography.interpretations.map((entry) => (
                <div key={entry.school} className="case-interpretation">
                  <b>{entry.school}</b>
                  <p>{entry.claim}</p>
                </div>
              ))}
            </div>
          </div>
        </TabsContent>

        <TabsContent value="meanwhile">
          <div className="case-section">
            <h3>Meanwhile in the world</h3>
            <p className="muted small">Contemporaneity is a frame, not evidence of contact.</p>
            <div className="case-meanwhile">
              {study.meanwhile.map((note) => (
                <div key={note.region} className="case-meanwhile-note">
                  <header>
                    <b>{note.region}</b>
                    {note.caseStudyId && (
                      <button type="button" className="case-inline-link" onClick={() => props.onOpenStudy(note.caseStudyId!)}>
                        <Link2 size={10} strokeWidth={1.8} aria-hidden /> Fly to linked case
                      </button>
                    )}
                  </header>
                  <p>{note.text}</p>
                </div>
              ))}
            </div>
            {related.length > 0 && (
              <p className="muted small">
                Cross-referenced in this atlas: {related.map((entry) => entry.title).join(' · ')}
              </p>
            )}
          </div>
        </TabsContent>
      </Tabs>

      <section className="case-dossier" aria-label="Live open-knowledge dossier">
        <header className="case-block-head">
          <div>
            <p className="kicker">Open dossier</p>
            <h3>Wikipedia · Wikidata · Wikimedia Commons</h3>
          </div>
          <button type="button" className="secondary-button" onClick={props.onFetchDossier} disabled={props.dossierLoading}>
            <RefreshCw size={11} strokeWidth={1.8} className={props.dossierLoading ? 'spin' : ''} aria-hidden />
            {props.dossierLoading ? 'Fetching…' : 'Fetch live'}
          </button>
        </header>
        {props.dossier ? (
          <div className={`case-dossier-body source-${props.dossier.source}`}>
            <div className="case-dossier-status">
              <span className={`case-source-chip ${props.dossier.source}`}>
                {props.dossier.source === 'live' ? 'Live APIs' : props.dossier.source === 'cache' ? 'Cached' : 'Offline fallback'}
              </span>
              {props.dossier.wikidata?.id && <span className="case-source-chip">Wikidata {props.dossier.wikidata.id}</span>}
              {props.dossier.commons?.license && <span className="case-source-chip">{props.dossier.commons.license}</span>}
            </div>
            <div className="case-dossier-grid">
              <div className="case-dossier-text">
                {props.dossier.wikipedia ? (
                  <>
                    <h4>{props.dossier.wikipedia.title}</h4>
                    <p>{props.dossier.wikipedia.extract}</p>
                    <a href={props.dossier.wikipedia.url} target="_blank" rel="noreferrer" className="case-inline-link">
                      <ExternalLink size={10} strokeWidth={1.8} aria-hidden /> Read on Wikipedia
                    </a>
                  </>
                ) : (
                  <p className="muted">
                    No live summary. The curated overview, causes and historiography above are complete offline.
                  </p>
                )}
                {props.dossier.wikidata && (
                  <p className="muted small">
                    Wikidata: {props.dossier.wikidata.label ?? props.dossier.wikidata.id}
                    {props.dossier.wikidata.description ? ` · ${props.dossier.wikidata.description}` : ''}
                    {wikidataInception !== null ? ` · inception ${formatHistoricalYear(wikidataInception)}` : ''}
                    {wikidataDissolution !== null ? ` · dissolution ${formatHistoricalYear(wikidataDissolution)}` : ''}
                  </p>
                )}
              </div>
              <figure className="case-dossier-figure">
                {props.dossier.commons && !imageFailed ? (
                  <>
                    <img
                      src={props.dossier.commons.url}
                      alt={`Archival image for ${study.title}`}
                      loading="lazy"
                      onError={() => setImageFailed(true)}
                    />
                    <figcaption>
                      {props.dossier.commons.artist ?? 'Wikimedia Commons'}
                      {props.dossier.commons.license ? ` · ${props.dossier.commons.license}` : ''}
                      {props.dossier.commons.descriptionUrl && (
                        <>
                          {' · '}
                          <a href={props.dossier.commons.descriptionUrl} target="_blank" rel="noreferrer">
                            file page
                          </a>
                        </>
                      )}
                    </figcaption>
                  </>
                ) : (
                  <div className="case-image-fallback" role="img" aria-label="No archival image available">
                    <ImageOff size={20} strokeWidth={1.4} aria-hidden />
                    <span>{imageFailed ? 'Image failed to load' : 'No Commons image resolved'}</span>
                    <small>The editorial card stands in; nothing is invented.</small>
                  </div>
                )}
              </figure>
            </div>
            {props.dossier.notes.length > 0 && (
              <ul className="case-dossier-notes">
                {props.dossier.notes.map((note) => (
                  <li key={note}>{note}</li>
                ))}
              </ul>
            )}
          </div>
        ) : (
          <p className="muted small">
            The curated dossier is complete offline. Fetching live metadata is optional and cached for a week; failed
            images fall back to an editorial card.
          </p>
        )}
      </section>

      <section className="case-historian" aria-label="AI historian">
        <header className="case-block-head">
          <div>
            <p className="kicker">AI Historian</p>
            <h3>Ask inside the evidence</h3>
          </div>
          <span
            className={`case-source-chip ${answer?.mode === 'oracle' ? 'live' : 'offline'}`}
            title={
              answer?.provenance
                ? `Providers: ${answer.provenance.providers} · open breakers: ${answer.provenance.openBreakers} · pruned citations: ${answer.provenance.citationsPruned}`
                : 'The deterministic archive synthesizer uses only the curated dossier.'
            }
          >
            {answer?.mode === 'oracle'
              ? translate(props.locale ?? 'en', 'provenance.live')
              : answer?.rejected
                ? translate(props.locale ?? 'en', 'provenance.archiveFallback')
                : translate(props.locale ?? 'en', 'provenance.deterministic')}
          </span>
        </header>
        <p className="muted small">
          Answers are restricted to this dossier. An oracle reply is rejected if it cites an unknown case or a year that
          is absent from the context.
        </p>
        <div className="case-suggestions">
          {['What if this had not happened?', 'Why did it happen?', 'What was happening meanwhile?', 'What is the evidence?'].map(
            (suggestion) => (
              <button key={suggestion} type="button" className="chip tiny" onClick={() => void ask(suggestion)} disabled={busy}>
                {suggestion}
              </button>
            ),
          )}
        </div>
        <form
          className="case-ask"
          onSubmit={(event) => {
            event.preventDefault();
            void ask(question);
          }}
        >
          <input
            value={question}
            onChange={(event) => setQuestion(event.target.value)}
            placeholder="Ask about causes, consequences, sources…"
            aria-label="Ask the historian"
            maxLength={500}
          />
          <button type="submit" className="primary-button" disabled={busy || !question.trim()}>
            <Send size={11} strokeWidth={1.8} aria-hidden /> {busy ? 'Reading…' : 'Ask'}
          </button>
        </form>
        {answer && (
          <div className="case-answer">
            <p>{answer.answer}</p>
            <footer>
              <span className="case-answer-intent">{answer.intent}</span>
              {answer.citations.map((id) => (
                <button key={id} type="button" className="case-citation" onClick={() => props.onOpenStudy(id)}>
                  [CS:{id}]
                </button>
              ))}
            </footer>
            {answer.rejected && <p className="case-answer-rejected">{answer.rejected}</p>}
          </div>
        )}
        {!props.online && (
          <p className="muted small">
            The grounded oracle route is not enabled in this build, so the deterministic archive answer is used. It is
            composed only from the fields above.
          </p>
        )}
      </section>

      <footer className="case-analysis-foot" id="case-sources">
        <BookOpen size={11} strokeWidth={1.8} aria-hidden />
        <span>
          Curated dossier. Primary evidence: {study.historiography.primary.citation}
          {study.links.wikipedia ? ` · Wikipedia: ${study.links.wikipedia}` : ''}
        </span>
        <Sparkles size={11} strokeWidth={1.8} aria-hidden />
      </footer>
    </article>
  );
}
