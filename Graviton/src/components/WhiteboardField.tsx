'use client';

import dynamic from 'next/dynamic';
import { useEffect, useRef } from 'react';
import type { KeyboardEventHandler } from 'react';
import type {
  AppState,
  BinaryFiles,
  ExcalidrawImperativeAPI,
} from '@excalidraw/excalidraw/types';
import type { ExcalidrawElement } from '@excalidraw/excalidraw/element/types';
import type { WhiteboardAnswer } from '@/lib/types';
import { normalizeWhiteboardAnswer } from '@/lib/whiteboard';
import styles from '@/app/student/lab/lab.module.css';

const Excalidraw = dynamic(
  () => import('@excalidraw/excalidraw').then((module) => module.Excalidraw),
  {
    ssr: false,
    loading: () => <div className={styles.whiteboardLoading}>Loading whiteboard...</div>,
  },
);

interface WhiteboardFieldProps {
  value: unknown;
  onChange: (value: WhiteboardAnswer) => void;
  readOnly?: boolean;
  helperText?: string;
  explanationLabel?: string;
  explanationPlaceholder?: string;
  height?: number;
  onExplanationFocus?: () => void;
  onExplanationKeyDown?: KeyboardEventHandler<HTMLTextAreaElement>;
}

const DEFAULT_HEIGHT = 360;
type PersistedAppState = Pick<AppState, 'viewBackgroundColor' | 'scrollX' | 'scrollY' | 'zoom'>;
const serializeWhiteboardValue = (scene: WhiteboardAnswer['scene'], explanation: string) =>
  JSON.stringify({
    scene: scene ?? null,
    explanation,
  });

const toExcalidrawScene = (scene: WhiteboardAnswer['scene']) => ({
  elements: (scene?.elements ?? []) as readonly ExcalidrawElement[],
  appState: scene?.appState as PersistedAppState | undefined,
  files: scene?.files as BinaryFiles | undefined,
});

export function WhiteboardField({
  value,
  onChange,
  readOnly = false,
  helperText,
  explanationLabel,
  explanationPlaceholder,
  height = DEFAULT_HEIGHT,
  onExplanationFocus,
  onExplanationKeyDown,
}: WhiteboardFieldProps) {
  const normalizedValue = normalizeWhiteboardAnswer(value);
  const explanation = normalizedValue.explanation;
  const sceneRef = useRef<WhiteboardAnswer['scene']>(normalizedValue.scene);
  const explanationRef = useRef(normalizedValue.explanation);
  const sceneSignatureRef = useRef(JSON.stringify(normalizedValue.scene ?? null));
  const valueSignatureRef = useRef(
    serializeWhiteboardValue(normalizedValue.scene, normalizedValue.explanation),
  );
  const excalidrawApiRef = useRef<ExcalidrawImperativeAPI | null>(null);

  useEffect(() => {
    explanationRef.current = explanation;
  }, [explanation]);

  useEffect(() => {
    const nextValue = normalizeWhiteboardAnswer(value);
    const nextSignature = JSON.stringify(nextValue.scene ?? null);
    sceneRef.current = nextValue.scene;
    explanationRef.current = nextValue.explanation;
    valueSignatureRef.current = serializeWhiteboardValue(nextValue.scene, nextValue.explanation);

    if (excalidrawApiRef.current && nextSignature !== sceneSignatureRef.current) {
      excalidrawApiRef.current.updateScene(toExcalidrawScene(nextValue.scene));
    }

    sceneSignatureRef.current = nextSignature;
  }, [value]);

  const commitScene = (scene: WhiteboardAnswer['scene'], nextExplanation: string) => {
    const nextValueSignature = serializeWhiteboardValue(scene, nextExplanation);
    if (nextValueSignature === valueSignatureRef.current) {
      return;
    }

    valueSignatureRef.current = nextValueSignature;
    onChange({
      scene,
      explanation: nextExplanation,
    });
  };

  const handleExplanationChange = (nextExplanation: string) => {
    explanationRef.current = nextExplanation;
    commitScene(sceneRef.current, nextExplanation);
  };

  return (
    <div className={styles.whiteboardField}>
      {helperText ? <p className={styles.helperText}>{helperText}</p> : null}

      <div
        className={`${styles.whiteboardCanvasShell} ${readOnly ? styles.whiteboardCanvasShellReadonly : ''}`}
        style={{ height: `${height}px` }}
      >
        <Excalidraw
          excalidrawAPI={(api) => {
            excalidrawApiRef.current = api;
          }}
          initialData={toExcalidrawScene(normalizedValue.scene)}
          onChange={(elements, appState, files) => {
            if (readOnly) {
              return;
            }

            const nextScene = {
              elements: [...elements],
              appState: {
                viewBackgroundColor: appState.viewBackgroundColor,
                scrollX: appState.scrollX,
                scrollY: appState.scrollY,
                zoom: appState.zoom,
              },
              files,
            };

            sceneRef.current = nextScene;
            sceneSignatureRef.current = JSON.stringify(nextScene);
            commitScene(nextScene, explanationRef.current);
          }}
          viewModeEnabled={readOnly}
          UIOptions={{
            canvasActions: {
              clearCanvas: !readOnly,
              export: false,
              loadScene: false,
              saveAsImage: false,
              saveToActiveFile: false,
              toggleTheme: false,
              changeViewBackgroundColor: !readOnly,
            },
            tools: {
              image: false,
            },
          }}
        />
      </div>

      <div className={styles.whiteboardExplanation}>
        <label className={styles.whiteboardSubLabel}>
          {explanationLabel || 'Explain your thought process'}
        </label>
        <textarea
          className={`${styles.input} ${styles.textarea}`}
          value={explanation}
          onChange={(event) => handleExplanationChange(event.target.value)}
          onFocus={onExplanationFocus}
          onKeyDown={onExplanationKeyDown}
          disabled={readOnly}
          placeholder={explanationPlaceholder}
        />
      </div>
    </div>
  );
}
