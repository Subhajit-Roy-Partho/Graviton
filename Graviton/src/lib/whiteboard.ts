import { WhiteboardAnswer, WhiteboardSceneData } from './types';

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null;

const normalizeScene = (value: unknown): WhiteboardSceneData | null => {
  if (!isRecord(value)) {
    return null;
  }

  const elements = Array.isArray(value.elements) ? value.elements : [];
  const appState = isRecord(value.appState) ? value.appState : undefined;
  const files = isRecord(value.files) ? value.files : undefined;

  if (!elements.length && !appState && !files) {
    return null;
  }

  return { elements, appState, files };
};

export const normalizeWhiteboardAnswer = (value: unknown): WhiteboardAnswer => {
  if (typeof value === 'string') {
    return {
      scene: null,
      explanation: value,
    };
  }

  if (!isRecord(value)) {
    return {
      scene: null,
      explanation: '',
    };
  }

  return {
    scene: normalizeScene(value.scene),
    explanation: typeof value.explanation === 'string' ? value.explanation : '',
  };
};

export const hasWhiteboardScene = (value: unknown): boolean => {
  const answer = normalizeWhiteboardAnswer(value);
  return Boolean(answer.scene?.elements?.length);
};

export const getWhiteboardPdfSummary = (value: unknown): string => {
  const answer = normalizeWhiteboardAnswer(value);
  const lines: string[] = [];

  if (hasWhiteboardScene(value)) {
    lines.push('Diagram included in embedded submission data.');
  }

  if (answer.explanation.trim()) {
    lines.push(`Explanation: ${answer.explanation.trim()}`);
  }

  return lines.join('\n') || 'No whiteboard response provided.';
};
