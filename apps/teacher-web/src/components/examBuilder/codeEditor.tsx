import Editor, { loader, type OnMount } from "@monaco-editor/react";
import * as monaco from 'monaco-editor/editor/editor.api.js';
import 'monaco-editor/languages/definitions/cpp/register.js';
import 'monaco-editor/languages/definitions/html/register.js';
import EditorWorker from 'monaco-editor/editor/editor.worker.js?worker&inline';

globalThis.MonacoEnvironment = { getWorker: () => new EditorWorker() };
loader.config({ monaco });

// Props for the reusable code editor box
interface CodeEditorProps {
  value: string;                     // current code text
  onChange: (value: string) => void; // fires when the teacher types
  height?: number;                   // editor height in pixels
  language?: 'c' | 'html';
  ariaLabel?: string;
  onMount?: OnMount;
}

// Use the light theme for HTML and coding editors.
export function CodeEditor({ value, onChange, height = 200, language = 'c', ariaLabel, onMount }: CodeEditorProps) {
  // Called every time Monaco detects a text change
  const handleChange = (newValue: string | undefined) => {
    onChange(newValue ?? "");
  };

  return (
    <Editor
      height={height}
      language={language}
      value={value}
      onChange={handleChange}
      theme="light"
      onMount={onMount}
      options={{
        ariaLabel,
        wordWrap: language === 'html' ? 'on' : 'off',
        fontSize: 13,
        fontFamily: "'JetBrains Mono', monospace",
        minimap: { enabled: false },
        scrollBeyondLastLine: false,
        automaticLayout: true,
        padding: { top: 12 },
        tabSize: 4,
      }}
    />
  );
}
