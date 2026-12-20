import { useState } from 'react';
import { FileText, Newspaper, X } from 'lucide-react';
import type { DispatchArticle } from '../sim/dispatch';
import { Badge } from './ui/badge';
import { Sheet, SheetContent } from './ui/sheet';
import { Tabs, TabsContent, TabsList, TabsTrigger } from './ui/tabs';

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
    <Sheet open onOpenChange={(next) => { if (!next) onClose(); }}>
      <SheetContent
        side="right"
        hideHeader
        title="Archival dispatch"
        description="The oracle dispatch: front page edition and diplomatic cable."
        className="dispatch-sheet dark-panel"
      >
        <Tabs value={tab} onValueChange={(value) => setTab(value as 'newspaper' | 'cable')} className="dispatch-tabs">
          <div className="dispatch-toolbar">
            <TabsList aria-label="Dispatch format">
              <TabsTrigger value="newspaper">
                <Newspaper size={12} strokeWidth={1.7} aria-hidden /> Front page
              </TabsTrigger>
              <TabsTrigger value="cable">
                <FileText size={12} strokeWidth={1.7} aria-hidden /> Diplomatic cable
              </TabsTrigger>
            </TabsList>
            <div className="dispatch-actions">
              <Badge variant={article.source === 'oracle' ? 'gold' : 'default'}>
                {article.source === 'oracle' ? 'Oracle edition' : 'Archive edition'}
              </Badge>
              {onOracle && (
                <button type="button" className="secondary-button small" onClick={onOracle} disabled={oracleBusy}>
                  {oracleBusy ? 'Consulting…' : 'Consult the oracle'}
                </button>
              )}
              <button type="button" className="icon-button" onClick={onClose} aria-label="File dispatch">
                <X size={12} strokeWidth={1.8} aria-hidden />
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

          <TabsContent value="newspaper">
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
          </TabsContent>

          <TabsContent value="cable">
            <div className="cable-view">
              <div className="cable-head">
                <span className="cable-stamp">SECRET</span>
                <button type="button" className="secondary-button small" onClick={copyCable}>
                  {copied ? 'Copied' : 'Copy cable'}
                </button>
              </div>
              <pre className="cable-text">{article.cable}</pre>
            </div>
          </TabsContent>
        </Tabs>
      </SheetContent>
    </Sheet>
  );
}
