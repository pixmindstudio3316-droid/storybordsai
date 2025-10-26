
import React, { useState, useCallback, useRef, useEffect } from 'react';
import { fileToBase64 } from './utils/fileUtils';
import { editImageWithGemini } from './services/geminiService';
import type { 
  CanvasNodeData, 
  Point, 
  CanvasTransform, 
  ImageNodeData,
  TextNodeData,
  ConnectionData
} from './types';
import { Toolbar } from './components/Toolbar';
import { ImageNode } from './components/ImageNode';
import { EditModal } from './components/EditModal';
import { TextNode } from './components/TextNode';

const INITIAL_TRANSFORM: CanvasTransform = { scale: 1, pan: { x: 0, y: 0 } };

const App: React.FC = () => {
  const [canvasNodes, setCanvasNodes] = useState<CanvasNodeData[]>([]);
  const [connections, setConnections] = useState<ConnectionData[]>([]);
  const [canvasTransform, setCanvasTransform] = useState<CanvasTransform>(INITIAL_TRANSFORM);
  const [isPanning, setIsPanning] = useState(false);
  const [activeDragNode, setActiveDragNode] = useState<string | null>(null);
  const [dragStart, setDragStart] = useState<Point | null>(null);
  const [modalNodeId, setModalNodeId] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [connectionStartNodeId, setConnectionStartNodeId] = useState<string | null>(null);
  const [connectionPreviewPos, setConnectionPreviewPos] = useState<Point | null>(null);

  const canvasRef = useRef<HTMLDivElement>(null);

  const handleFileUpload = useCallback(async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;

    try {
      const base64 = await fileToBase64(file);
      const newNode: ImageNodeData = {
        id: crypto.randomUUID(),
        type: 'image',
        src: base64,
        mimeType: file.type,
        position: { x: window.innerWidth / 2, y: window.innerHeight / 2 },
      };
      setCanvasNodes((prev) => [...prev, newNode]);
    } catch (error) {
      console.error('File upload failed:', error);
      alert('Failed to upload image. Please try again.');
    }
    event.target.value = '';
  }, []);

  const handleGenerate = useCallback(async (prompt: string) => {
    if (!modalNodeId) return;
    
    const sourceNode = canvasNodes.find(n => n.id === modalNodeId);
    if (!sourceNode || sourceNode.type !== 'image') return;

    setIsLoading(true);
    try {
      const result = await editImageWithGemini(sourceNode.src, sourceNode.mimeType, prompt);
      if (result) {
        const newNode: ImageNodeData = {
          id: crypto.randomUUID(),
          type: 'image',
          src: result.base64,
          mimeType: result.mimeType,
          position: { x: sourceNode.position.x + 300, y: sourceNode.position.y },
          prompt: prompt,
        };
        const newConnection: ConnectionData = {
          id: crypto.randomUUID(),
          from: sourceNode.id,
          to: newNode.id,
        };
        setCanvasNodes(prev => [...prev, newNode]);
        setConnections(prev => [...prev, newConnection]);
        setModalNodeId(null);
      }
    } catch (error) {
      console.error(error);
      alert((error as Error).message || "An unknown error occurred.");
    } finally {
      setIsLoading(false);
    }
  }, [modalNodeId, canvasNodes]);

  const handleAddText = useCallback(() => {
    const newNode: TextNodeData = {
      id: crypto.randomUUID(),
      type: 'text',
      position: { x: window.innerWidth / 2, y: window.innerHeight / 2 },
      text: 'Double click to edit',
      width: 200,
      height: 60,
    };
    setCanvasNodes(prev => [...prev, newNode]);
  }, []);

  const handleUpdateText = useCallback((nodeId: string, text: string) => {
    setCanvasNodes(prev => prev.map(n => 
      n.id === nodeId && n.type === 'text' ? { ...n, text } : n
    ));
  }, []);

  const handleStartConnection = useCallback((e: React.PointerEvent, nodeId: string) => {
    e.stopPropagation();
    setConnectionStartNodeId(nodeId);
  }, []);

  const handlePointerDown = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest('[data-node-id]')) {
      return;
    }
    setIsPanning(true);
    setDragStart({ x: e.clientX, y: e.clientY });
  }, []);

  const handlePointerMove = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
    const worldPos = {
      x: (e.clientX - canvasTransform.pan.x) / canvasTransform.scale,
      y: (e.clientY - canvasTransform.pan.y) / canvasTransform.scale,
    };

    if (connectionStartNodeId) {
      setConnectionPreviewPos(worldPos);
    } else if (isPanning && dragStart) {
      const dx = e.clientX - dragStart.x;
      const dy = e.clientY - dragStart.y;
      setCanvasTransform(prev => ({
        ...prev,
        pan: { x: prev.pan.x + dx, y: prev.pan.y + dy },
      }));
      setDragStart({ x: e.clientX, y: e.clientY });
    } else if (activeDragNode && dragStart) {
      const dx = (e.clientX - dragStart.x) / canvasTransform.scale;
      const dy = (e.clientY - dragStart.y) / canvasTransform.scale;
      setCanvasNodes(prevNodes =>
        prevNodes.map(node =>
          node.id === activeDragNode
            ? { ...node, position: { x: node.position.x + dx, y: node.position.y + dy } }
            : node
        )
      );
      setDragStart({ x: e.clientX, y: e.clientY });
    }
  }, [isPanning, activeDragNode, dragStart, canvasTransform.scale, canvasTransform.pan, connectionStartNodeId]);

  const handlePointerUp = useCallback((e: React.PointerEvent) => {
    if (connectionStartNodeId) {
      const targetElement = (e.target as HTMLElement).closest('[data-node-id]');
      const targetNodeId = targetElement?.getAttribute('data-node-id');

      if (targetNodeId && targetNodeId !== connectionStartNodeId) {
        const newConnection: ConnectionData = {
          id: crypto.randomUUID(),
          from: connectionStartNodeId,
          to: targetNodeId,
        };
        setConnections(prev => [...prev, newConnection]);
      }
    }
    
    setIsPanning(false);
    setActiveDragNode(null);
    setDragStart(null);
    setConnectionStartNodeId(null);
    setConnectionPreviewPos(null);
  }, [connectionStartNodeId]);

  const handleWheel = useCallback((e: WheelEvent) => {
    e.preventDefault();
    const zoomFactor = 1.1;
    const newScale = e.deltaY < 0 ? canvasTransform.scale * zoomFactor : canvasTransform.scale / zoomFactor;
    setCanvasTransform(prev => ({...prev, scale: Math.max(0.1, Math.min(newScale, 5))}));
  }, [canvasTransform.scale]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (canvas) {
      canvas.addEventListener('wheel', handleWheel, { passive: false });
      return () => {
        canvas.removeEventListener('wheel', handleWheel);
      };
    }
  }, [handleWheel]);

  const handleNodeDragStart = useCallback((e: React.PointerEvent<HTMLDivElement>, nodeId: string) => {
    e.stopPropagation();
    setActiveDragNode(nodeId);
    setDragStart({ x: e.clientX, y: e.clientY });
  }, []);
  
  const resetView = useCallback(() => setCanvasTransform(INITIAL_TRANSFORM), []);
  const zoomIn = useCallback(() => setCanvasTransform(t => ({...t, scale: Math.min(t.scale * 1.2, 5)})), []);
  const zoomOut = useCallback(() => setCanvasTransform(t => ({...t, scale: Math.max(t.scale / 1.2, 0.1)})), []);
  
  const modalNode = canvasNodes.find(node => node.id === modalNodeId && node.type === 'image') as ImageNodeData | undefined;

  return (
    <div
      ref={canvasRef}
      className="w-screen h-screen overflow-hidden bg-gray-900 select-none cursor-grab active:cursor-grabbing"
      style={{
          backgroundImage: 'radial-gradient(circle at center, rgba(255, 255, 255, 0.05) 1px, transparent 1px)',
          backgroundSize: '20px 20px',
      }}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerLeave={handlePointerUp}
    >
      <div
        className="w-full h-full"
        style={{
          transform: `translate(${canvasTransform.pan.x}px, ${canvasTransform.pan.y}px) scale(${canvasTransform.scale})`,
          transition: isPanning || activeDragNode || connectionStartNodeId ? 'none' : 'transform 0.1s ease-out',
        }}
      >
        <svg className="absolute top-0 left-0 w-full h-full" style={{ overflow: 'visible' }}>
          <defs>
            <marker id="arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
              <path d="M 0 0 L 10 5 L 0 10 z" fill="rgba(107, 114, 128, 0.5)" />
            </marker>
          </defs>
          
          {connections.map(conn => {
            const fromNode = canvasNodes.find(n => n.id === conn.from);
            const toNode = canvasNodes.find(n => n.id === conn.to);
            if(fromNode && toNode) {
              return (
                <line
                  key={conn.id}
                  x1={fromNode.position.x}
                  y1={fromNode.position.y}
                  x2={toNode.position.x}
                  y2={toNode.position.y}
                  stroke="rgba(107, 114, 128, 0.5)"
                  strokeWidth="2"
                  markerEnd="url(#arrow)"
                />
              );
            }
            return null;
          })}

          {connectionStartNodeId && connectionPreviewPos && (() => {
            const startNode = canvasNodes.find(n => n.id === connectionStartNodeId);
            if (!startNode) return null;
            return (
              <line
                x1={startNode.position.x}
                y1={startNode.position.y}
                x2={connectionPreviewPos.x}
                y2={connectionPreviewPos.y}
                stroke="rgba(99, 102, 241, 0.8)"
                strokeWidth="2"
                strokeDasharray="5 5"
              />
            );
          })()}
        </svg>

        {canvasNodes.map(node => {
          if (node.type === 'image') {
            return (
              <ImageNode
                key={node.id}
                node={node}
                onDragStart={handleNodeDragStart}
                onEdit={setModalNodeId}
                onStartConnection={handleStartConnection}
                isSelected={activeDragNode === node.id}
              />
            );
          }
          if (node.type === 'text') {
            return (
              <TextNode
                key={node.id}
                node={node}
                onDragStart={handleNodeDragStart}
                onUpdateText={handleUpdateText}
                onStartConnection={handleStartConnection}
                isSelected={activeDragNode === node.id}
              />
            );
          }
          return null;
        })}
      </div>
      
      {!canvasNodes.length && (
          <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 text-center text-gray-500 pointer-events-none">
            <h1 className="text-3xl font-bold text-gray-400">Gemini Infinite Canvas</h1>
            <p className="mt-2">Upload an image or add text to get started.</p>
          </div>
      )}

      <Toolbar 
        onUpload={handleFileUpload} 
        onAddText={handleAddText}
        onZoomIn={zoomIn}
        onZoomOut={zoomOut}
        onResetView={resetView}
      />
      
      <EditModal
        node={modalNode || null}
        onClose={() => setModalNodeId(null)}
        onGenerate={handleGenerate}
        isLoading={isLoading}
      />
    </div>
  );
};

export default App;
