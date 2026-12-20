import { useState } from 'react';
import type { DispatchArticle } from '../sim/dispatch';

interface DispatchModalProps {
  article: DispatchArticle;
  oracleBusy?: boolean;
  grounding?: string[];
  onOracle?: () => void;
  onClose: () => void;
}

export function DispatchModal({ article, oracleBusy, grounding, onOracle, onClose }: DispatchModalProps) {
  const [tab, setTab] = useState<'newspaper' | 'cable'>('newspaper');
  const [copied, setCopied] = useState(false);

  const copyCable = async () => {
    try {
      await navigator.clipboard.writeText(article.cable);
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    } catch {
      setCopied(false);
    }
  };

  return (
    <div className="modal-scrim" role="presentation" onClick={onClose}>
      <section
        className="dispatch-modal paper dark-panel"
        role="dialog"
        aria-modal="true"
        aria-label="Archival dispatch"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="dispatch-toolbar">
          <div className="tab-group" role="tablist" aria-label="Dispatch format">
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'newspaper'}
              className={`tab ${tab === 'newspaper' ? 'active' : ''}`}
              onClick={() => setTab('newspaper')}
            >
              Front page
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'cable'}
              className={`tab ${tab === 'cable' ? 'active' : ''}`}
              onClick={() => setTab('cable')}
            >
              Diplomatic cable
            </button>
          </div>
          <div className="dispatch-actions">
            <span className={`badge ${article.source === 'oracle' ? 'gold' : ''}`}>
              {article.source === 'oracle' ? 'Oracle edition' : 'Archive edition'}
            </span>
            {onOracle && (
              <button type="button" className="secondary-button small" onClick={onOracle} disabled={oracleBusy}>
                {oracleBusy ? 'Consulting…' : 'Consult the oracle'}
              </button>
            )}
            <button type="button" className="icon-button" onClick={onClose} aria-label="File dispatch">
              ✕
            </button>
          </div>
        </div>

        {grounding && grounding.length > 0 && (
          <div className="dispatch-grounding">
            <span className="kicker">Grounded in the sharpest model divergences</span>
            <div className="grounding-chips">
              {grounding.map((item) => (
                <span key={item} className="effect-chip">{item}</span>
              ))}
            </div>
          </div>
        )}

        {tab === 'newspaper' ? (
          <article className="newspaper">
            <header className="newspaper-head">
              <p className="newspaper-strap">{article.strap}</p>
              <h2 className="newspaper-masthead">{article.masthead}</h2>
              <p className="newspaper-edition">{article.edition}</p>
            </header>
            <div className="newspaper-rule" />
            <h3 className="newspaper-headline">{article.headline}</h3>
            <p className="newspaper-subhead">{article.subhead}</p>
            <div className="newspaper-dateline">
              <span>{article.dateline}</span>
              <span>By our own correspondent</span>
            </div>
            <div className="newspaper-body">
              <div className="newspaper-columns">
                {article.paragraphs.map((p, i) => (
                  <p key={i} className={i === 0 ? 'dropcap' : ''}>{p}</p>
                ))}
              </div>
              <aside className="newspaper-aside">
                <section className="news-box">
                  <h4>Telegraphic Intelligence</h4>
                  <ul>
                    {article.telegraph.map((t) => (
                      <li key={t}>{t}</li>
                    ))}
                  </ul>
                </section>
                <section className="news-box">
                  <h4>Market Prices</h4>
                  <table className="price-table">
                    <tbody>
                      {article.commodities.map((c) => (
                        <tr key={c.name}>
                          <td>{c.name}</td>
                          <td className="num">{c.price}</td>
                          <td className={`trend ${c.trend === '▲' ? 'up' : c.trend === '▼' ? 'down' : ''}`}>{c.trend}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </section>
                <section className="news-box">
                  <h4>Meteorological</h4>
                  <p>{article.weather}</p>
                </section>
                <section className="news-box advert">
                  <h4>{article.advert.title}</h4>
                  <p>{article.advert.body}</p>
                </section>
              </aside>
            </div>
            <footer className="newspaper-foot">
              <span>Printed at the Atlas Press · {article.dateline}</span>
              <span>Seed {article.seed}</span>
            </footer>
          </article>
        ) : (
          <div className="cable-view">
            <div className="cable-head">
              <span className="cable-stamp">SECRET</span>
              <button type="button" className="secondary-button small" onClick={copyCable}>
                {copied ? 'Copied' : 'Copy cable'}
              </button>
            </div>
            <pre className="cable-text">{article.cable}</pre>
          </div>
        )}
      </section>
    </div>
  );
}
