import { useMemo, useState } from 'react';
import type { DecisionChoice, Scenario } from '../data/types';
import { branchCommitment, commitDagNode, poseidonParams } from '../lib/poseidon';
import { blsSuite, cosignCommitment } from '../lib/bls';
import { openSealedScenario, sealScenario, type SealedEnvelope } from '../lib/seal';
import { Badge } from './ui/badge';
import { Separator } from './ui/separator';

interface CipherLedgerProps {
  scenario: Scenario;
  year: number;
  path: DecisionChoice[];
}

const shorten = (hex: string, head = 14, tail = 8): string =>
  hex.length <= head + tail + 1 ? hex : `${hex.slice(0, head)}â€¦${hex.slice(-tail)}`;

export function CipherLedger({ scenario, year, path }: CipherLedgerProps) {
  const [passphrase, setPassphrase] = useState('');
  const [envelope, setEnvelope] = useState<SealedEnvelope | null>(null);
  const [sealStatus, setSealStatus] = useState<string | null>(null);

  const commitment = useMemo(
    () => branchCommitment(path.map((c) => ({ decisionId: c.decisionId, optionId: c.optionId }))),
    [path],
  );

  const dagCommitment = useMemo(() => {
    let head = commitDagNode({ parents: [], year: scenario.startYear, payload: 'recorded-history' });
    for (const choice of path) {
      head = commitDagNode({
        parents: [head],
        year: scenario.decisions.find((d) => d.id === choice.decisionId)?.year ?? year,
        payload: `${choice.decisionId}|${choice.optionId}`,
      });
    }
    return head;
  }, [path, scenario, year]);

  const attestation = useMemo(
    () => cosignCommitment(['reader', 'archivist'], commitment),
    [commitment],
  );

  const payload = useMemo(
    () => JSON.stringify({ scenario: scenario.id, title: scenario.title, year, path, commitment }, null, 2),
    [scenario, year, path, commitment],
  );

  const seal = () => {
    try {
      setEnvelope(sealScenario(payload, passphrase));
      setSealStatus('sealed Â· ascon-128a then xchacha20-poly1305');
    } catch (error) {
      setEnvelope(null);
      setSealStatus(error instanceof Error ? error.message : 'sealing failed');
    }
  };

  const open = () => {
    if (!envelope) return;
    try {
      const opened = openSealedScenario(envelope, passphrase);
      setSealStatus(opened === payload ? 'verified Â· plaintext matches the branch' : 'mismatch Â· wrong branch payload');
    } catch {
      setSealStatus('failed Â· wrong passphrase or tampered envelope');
    }
  };

  return (
    <div className="cipher-ledger">
      <section className="cipher-block">
        <div className="cipher-head">
          <p className="kicker">Poseidon branch commitment Â· Fp</p>
          <Badge variant="gold">algebraic</Badge>
        </div>
        <code className="cipher-hex">{commitment}</code>
        <p className="muted small">
          sponge rate {poseidonParams.rate} Â· capacity {poseidonParams.capacity} Â· {poseidonParams.roundsFull} full +{' '}
          {poseidonParams.roundsPartial} partial rounds Â· {poseidonParams.field}
        </p>
      </section>

      <section className="cipher-block">
        <div className="cipher-head">
          <p className="kicker">Timeline DAG node</p>
          <Badge variant="outline">{path.length} fork{path.length === 1 ? '' : 's'}</Badge>
        </div>
        <code className="cipher-hex">{dagCommitment}</code>
        <p className="muted small">Parent-linked Poseidon nodes; each fork commits to the branch before it.</p>
      </section>

      <section className="cipher-block">
        <div className="cipher-head">
          <p className="kicker">BLS12-381 aggregate attestation</p>
          <Badge variant={attestation.verified ? 'pos' : 'neg'}>
            {attestation.verified ? 'verified' : 'unverified'}
          </Badge>
        </div>
        <ul className="cosigner-list">
          {attestation.cosigners.map((cosigner) => (
            <li key={cosigner.authorId}>
              <span className="cosigner-name">{cosigner.authorId}</span>
              <span className="num muted">{shorten(cosigner.publicKey, 10, 6)}</span>
            </li>
          ))}
        </ul>
        <div className="cipher-field">
          <span>aggregate Ïƒ</span>
          <code>{shorten(attestation.aggregateSignature, 18, 10)}</code>
        </div>
        <div className="cipher-field">
          <span>aggregate pk</span>
          <code>{shorten(attestation.aggregatePublicKey, 18, 10)}</code>
        </div>
        <p className="muted small">
          {blsSuite.curve} Â· {blsSuite.signatureBytes}-byte signatures Â· {blsSuite.publicKeyBytes}-byte keys Â· one pairing check
          for the whole quorum.
        </p>
      </section>

      <section className="cipher-block">
        <div className="cipher-head">
          <p className="kicker">Seal this branch</p>
          <Badge variant="midnight">ascon + xchacha</Badge>
        </div>
        <label className="field-block">
          <span>Passphrase</span>
          <input
            className="text-input"
            type="password"
            value={passphrase}
            placeholder="A phrase known only to your war roomâ€¦"
            onChange={(e) => {
              setPassphrase(e.target.value);
              setSealStatus(null);
            }}
          />
        </label>
        <div className="cipher-actions">
          <button type="button" className="primary-button" onClick={seal} disabled={!passphrase}>
            Seal branch
          </button>
          <button type="button" className="secondary-button" onClick={open} disabled={!envelope || !passphrase}>
            Open sealed
          </button>
        </div>
        {envelope && (
          <>
            <Separator />
            <textarea
              className="note-input cipher-envelope"
              readOnly
              rows={4}
              aria-label="Sealed envelope"
              value={JSON.stringify(envelope, null, 2)}
            />
          </>
        )}
        {sealStatus && <p className={`cipher-status ${sealStatus.startsWith('verified') ? 'pos' : ''}`}>{sealStatus}</p>}
        <p className="muted small">
          Ascon-128a authenticates the archive first; XChaCha20-Poly1305 wraps the result. Both tags must hold before a byte
          is returned.
        </p>
      </section>
    </div>
  );
}
