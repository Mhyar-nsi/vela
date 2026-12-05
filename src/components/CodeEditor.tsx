import { useEffect, useRef } from 'react';
import { EditorState } from '@codemirror/state';
import {
  EditorView,
  drawSelection,
  highlightActiveLine,
  highlightActiveLineGutter,
  highlightSpecialChars,
  keymap,
  lineNumbers,
} from '@codemirror/view';
import { defaultKeymap, history, historyKeymap, indentWithTab } from '@codemirror/commands';
import {
  bracketMatching,
  defaultHighlightStyle,
  indentOnInput,
  syntaxHighlighting,
} from '@codemirror/language';
import { html } from '@codemirror/lang-html';
import { json } from '@codemirror/lang-json';
import { highlightSelectionMatches, openSearchPanel, searchKeymap } from '@codemirror/search';

export type CodeLanguage = 'html' | 'json' | 'text';

const baseTheme = EditorView.theme({
  '&': {
    backgroundColor: 'var(--v-surface)',
    color: 'var(--v-text)',
    height: '100%',
  },
  '.cm-content': { caretColor: 'var(--v-accent)', padding: '8px 0' },
  '.cm-gutters': {
    backgroundColor: 'var(--v-surface)',
    color: 'var(--v-text-3)',
    border: 'none',
    paddingRight: '4px',
  },
  '.cm-activeLine': { backgroundColor: 'var(--v-surface-2)' },
  '.cm-activeLineGutter': { backgroundColor: 'var(--v-surface-2)', color: 'var(--v-text-2)' },
  '.cm-selectionBackground, &.cm-focused .cm-selectionBackground, ::selection': {
    backgroundColor: 'var(--v-accent-soft)',
  },
  '.cm-cursor': { borderLeftColor: 'var(--v-accent)' },
  '.cm-tooltip': {
    backgroundColor: 'var(--v-surface-2)',
    border: '1px solid var(--v-border-strong)',
    color: 'var(--v-text)',
  },
  '.cm-panels': {
    backgroundColor: 'var(--v-surface-2)',
    color: 'var(--v-text)',
  },
  '.cm-textfield': {
    backgroundColor: 'var(--v-surface)',
    color: 'var(--v-text)',
    border: '1px solid var(--v-border-strong)',
  },
  '.cm-button': {
    backgroundColor: 'var(--v-surface-3)',
    backgroundImage: 'none',
    border: '1px solid var(--v-border-strong)',
    color: 'var(--v-text)',
  },
});

const languageExtension = (language: CodeLanguage) => {
  if (language === 'html') return html({ matchClosingTags: true, autoCloseTags: true });
  if (language === 'json') return json();
  return [];
};

/**
 * CodeMirror 6 is used for two real jobs: a read-only viewer with search (page source, JSON
 * output) and a small editable prompt for the console. It is not a general editor.
 */
export function CodeEditor({
  value,
  language = 'text',
  readOnly = true,
  onChange,
  ariaLabel,
  testId,
  searchSignal = 0,
}: {
  value: string;
  language?: CodeLanguage;
  readOnly?: boolean;
  onChange?: (next: string) => void;
  ariaLabel: string;
  testId?: string;
  /** Increment to open CodeMirror's search panel (used by the Source panel's Find button). */
  searchSignal?: number;
}) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const viewRef = useRef<EditorView | null>(null);
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    const view = new EditorView({
      parent: host,
      state: EditorState.create({
        doc: value,
        extensions: [
          lineNumbers(),
          highlightActiveLineGutter(),
          highlightSpecialChars(),
          history(),
          drawSelection(),
          indentOnInput(),
          bracketMatching(),
          highlightActiveLine(),
          highlightSelectionMatches(),
          syntaxHighlighting(defaultHighlightStyle, { fallback: true }),
          keymap.of([...defaultKeymap, ...historyKeymap, ...searchKeymap, indentWithTab]),
          languageExtension(language),
          baseTheme,
          EditorView.lineWrapping,
          EditorState.readOnly.of(readOnly),
          EditorView.editable.of(!readOnly),
          EditorView.contentAttributes.of({ 'aria-label': ariaLabel }),
          EditorView.updateListener.of((update) => {
            if (update.docChanged) onChangeRef.current?.(update.state.doc.toString());
          }),
        ],
      }),
    });
    viewRef.current = view;
    return () => {
      view.destroy();
      viewRef.current = null;
    };
    // The editor is rebuilt only when its language or editability changes; content updates
    // are applied in place below so search state and scroll position survive.
  }, [language, readOnly, ariaLabel]);

  useEffect(() => {
    const view = viewRef.current;
    if (!view) return;
    const current = view.state.doc.toString();
    if (current === value) return;
    view.dispatch({
      changes: { from: 0, to: current.length, insert: value },
    });
  }, [value]);

  useEffect(() => {
    const view = viewRef.current;
    if (!view || searchSignal === 0) return;
    openSearchPanel(view);
  }, [searchSignal]);

  return <div className="v-code" ref={hostRef} data-testid={testId} />;
}
