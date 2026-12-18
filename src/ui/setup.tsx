"use client";

import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import type { ModelInfo } from "@/core/types";
import { PROVIDERS, providerById } from "@/providers";
import { teachDemo } from "@/providers/demo";
import type { Target } from "@/runner";
import { BUILTIN_SUITES } from "@/suites/builtin";
import { parseSuiteCsv, parseSuiteJson, SuiteError } from "@/suites/parse";
import type { Suite } from "@/suites/types";

const field = "h-9 rounded-md border bg-background px-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring";

const EXAMPLE = `{
  "name": "My test set",
  "system": "Answer in one word.",
  "cases": [
    { "input": "What colour is the sky on a clear day?", "check": { "type": "exact", "value": "blue" } }
  ]
}`;

const keyName = (providerId: string) => `evalbench.key.${providerId}`;

export function readKey(providerId: string): string | undefined {
  if (typeof window === "undefined") return undefined;
  return window.sessionStorage.getItem(keyName(providerId)) ?? undefined;
}

interface Props {
  suite: Suite;
  onSuite: (s: Suite) => void;
  targets: Target[];
  onTargets: (t: Target[]) => void;
  disabled: boolean;
}

export function Setup({ suite, onSuite, targets, onTargets, disabled }: Props) {
  const [pasting, setPasting] = useState(false);
  const [text, setText] = useState("");
  const [suiteError, setSuiteError] = useState<string | null>(null);

  const [providerId, setProviderId] = useState("demo");
  const [key, setKey] = useState("");
  const [models, setModels] = useState<ModelInfo[]>([]);
  const [modelId, setModelId] = useState("");
  const [loading, setLoading] = useState(false);
  const [modelError, setModelError] = useState<string | null>(null);

  const provider = providerById(providerId)!;

  useEffect(() => {
    setModels([]);
    setModelId("");
    setModelError(null);
    setKey(readKey(providerId) ?? "");
    if (!provider.needsKey) {
      provider.listModels(undefined).then((m) => {
        setModels(m);
        setModelId(m[0]?.id ?? "");
      });
    }
  }, [providerId, provider]);

  const loadModels = async () => {
    setLoading(true);
    setModelError(null);
    try {
      // The key stays in this tab and goes only to the provider named beside the box.
      window.sessionStorage.setItem(keyName(providerId), key.trim());
      const list = await provider.listModels(key.trim());
      setModels(list);
      setModelId(list[0]?.id ?? "");
      if (list.length === 0) setModelError("The provider returned no models for this key.");
    } catch (err) {
      setModelError(err instanceof Error ? err.message : String(err));
    } finally {
      setLoading(false);
    }
  };

  const addModel = () => {
    const info = models.find((m) => m.id === modelId) ?? (modelId ? { id: modelId, label: modelId } : undefined);
    if (!info) return;
    const id = `${provider.id}/${info.id}`;
    if (targets.some((t) => t.id === id)) return;
    onTargets([
      ...targets,
      {
        id,
        provider,
        model: info.id,
        label: provider.needsKey ? `${info.label} (${provider.label})` : info.label,
        key: provider.needsKey ? key.trim() : undefined,
        price: info.price,
      },
    ]);
  };

  const usePasted = () => {
    try {
      const parsed = text.trimStart().startsWith("{") ? parseSuiteJson(text) : parseSuiteCsv(text);
      teachDemo(parsed.cases.map((c) => ({ input: c.input, sample: c.sample })));
      setSuiteError(null);
      onSuite(parsed);
      setPasting(false);
    } catch (err) {
      setSuiteError(err instanceof SuiteError ? err.message : "Could not read this test set.");
    }
  };

  return (
    <section className="grid gap-6 rounded-xl border p-5 md:grid-cols-2">
      <div className="grid content-start gap-3">
        <h2 className="font-semibold">1. Test set</h2>
        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Test set"
            className={field}
            disabled={disabled}
            value={BUILTIN_SUITES.some((s) => s.id === suite.id) ? suite.id : "custom"}
            onChange={(e) => {
              const s = BUILTIN_SUITES.find((b) => b.id === e.target.value);
              if (s) onSuite(s);
            }}
          >
            {BUILTIN_SUITES.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name} ({s.cases.length} cases)
              </option>
            ))}
            {!BUILTIN_SUITES.some((s) => s.id === suite.id) && (
              <option value="custom">
                {suite.name} ({suite.cases.length} cases)
              </option>
            )}
          </select>
          <Button type="button" variant="outline" size="sm" disabled={disabled} onClick={() => setPasting(!pasting)}>
            {pasting ? "Cancel" : "Paste your own"}
          </Button>
        </div>
        <p className="text-sm text-muted-foreground">{suite.description || "Your own test set."}</p>
        {pasting && (
          <div className="grid gap-2">
            <textarea
              aria-label="Your test set"
              className="min-h-44 rounded-md border bg-background p-3 font-mono text-xs outline-none focus-visible:ring-2 focus-visible:ring-ring"
              placeholder={EXAMPLE}
              value={text}
              onChange={(e) => setText(e.target.value)}
            />
            <p className="text-xs text-muted-foreground">
              JSON as in the example, or CSV with <code>input</code> and <code>expected</code> columns. Check types:
              exact, contains, any_of, regex, json.
            </p>
            {suiteError && <p className="text-sm text-rose-600">{suiteError}</p>}
            <div>
              <Button type="button" size="sm" onClick={usePasted} disabled={!text.trim()}>
                Use this test set
              </Button>
            </div>
          </div>
        )}
      </div>

      <div className="grid content-start gap-3">
        <h2 className="font-semibold">2. Models</h2>
        <div className="flex flex-wrap items-center gap-2">
          <select aria-label="Provider" className={field} disabled={disabled} value={providerId} onChange={(e) => setProviderId(e.target.value)}>
            {PROVIDERS.map((p) => (
              <option key={p.id} value={p.id}>
                {p.label}
              </option>
            ))}
          </select>
          {models.length > 0 && (
            <>
              <input
                aria-label="Model"
                className={`${field} min-w-56 flex-1`}
                list="model-list"
                value={modelId}
                disabled={disabled}
                onChange={(e) => setModelId(e.target.value)}
              />
              <datalist id="model-list">
                {models.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.label}
                  </option>
                ))}
              </datalist>
              <Button type="button" size="sm" disabled={disabled || !modelId} onClick={addModel}>
                Add
              </Button>
            </>
          )}
        </div>
        {provider.needsKey && (
          <div className="grid gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <input
                aria-label={`${provider.label} API key`}
                className={`${field} min-w-56 flex-1`}
                type="password"
                autoComplete="off"
                placeholder={`${provider.label} API key`}
                value={key}
                disabled={disabled}
                onChange={(e) => setKey(e.target.value)}
              />
              <Button type="button" variant="outline" size="sm" disabled={disabled || loading || !key.trim()} onClick={loadModels}>
                {loading ? "Loading" : "Load models"}
              </Button>
            </div>
            <p className="text-xs text-muted-foreground">
              Your key is sent from this browser tab straight to {provider.host}. It is not sent to this site, and it is
              forgotten when you close the tab.
            </p>
          </div>
        )}
        {modelError && <p className="text-sm text-rose-600">{modelError}</p>}
        <ul className="flex flex-wrap gap-2">
          {targets.map((t) => (
            <li key={t.id} className="flex items-center gap-2 rounded-full border py-1 pl-3 pr-1 text-sm">
              {t.label}
              <button
                type="button"
                aria-label={`Remove ${t.label}`}
                className="grid size-5 place-items-center rounded-full text-muted-foreground hover:bg-muted hover:text-foreground disabled:opacity-40"
                disabled={disabled}
                onClick={() => onTargets(targets.filter((x) => x.id !== t.id))}
              >
                ×
              </button>
            </li>
          ))}
        </ul>
        {targets.length === 0 && <p className="text-sm text-muted-foreground">Add at least one model.</p>}
      </div>
    </section>
  );
}
