
export interface Point {
  x: number;
  y: number;
}

export interface ImageNodeData {
  id: string;
  type: 'image';
  src: string;
  mimeType: string;
  position: Point;
  prompt?: string;
}

export interface TextNodeData {
  id: string;
  type: 'text';
  position: Point;
  text: string;
  width: number;
  height: number;
}

export type CanvasNodeData = ImageNodeData | TextNodeData;

export interface ConnectionData {
    id: string;
    from: string;
    to: string;
}

export interface CanvasTransform {
  scale: number;
  pan: Point;
}
