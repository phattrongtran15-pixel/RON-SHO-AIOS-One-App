import React, { useEffect, useRef, useState } from 'react';
import {
  Check,
  Copy,
  Download,
  Film,
  Image as ImageIcon,
  Loader2,
  Mic,
  PenTool,
  Plus,
  Square,
  Trash2,
  Upload,
  Wand2,
  X,
} from 'lucide-react';
import {
  generateOrEditImage,
  pollVideoGeneration,
  startVideoGeneration,
  transcribeAudioFile,
} from '../../core/aiGateway';
import { createId, db } from '../../core/db';
import { formatViDateTime } from '../../core/logic';
import type { MediaAsset, WorkspacePage } from '../../core/types';

interface StudioMediaProps {
  mediaAssets: MediaAsset[];
  activePage: WorkspacePage | null;
  onInsertIntoDocument: (markdownSnippet: string, note: string) => void;
  onSaveMediaAsset: (asset: MediaAsset) => Promise<void>;
  onDeleteMediaAsset: (assetId: string) => Promise<void>;
  onNotify: (msg: string) => void;
}

type StudioTab = 'image' | 'video' | 'transcribe';

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const res = typeof reader.result === 'string' ? reader.result : '';
      const comma = res.indexOf(',');
      resolve(comma >= 0 ? res.slice(comma + 1) : res);
    };
    reader.onerror = () => reject(new Error('Không thể đọc dữ liệu tệp.'));
    reader.readAsDataURL(blob);
  });
}

export const StudioMedia: React.FC<StudioMediaProps> = ({
  mediaAssets,
  activePage,
  onInsertIntoDocument,
  onSaveMediaAsset,
  onDeleteMediaAsset,
  onNotify,
}) => {
  const [tab, setTab] = useState<StudioTab>('image');

  // Image Create & Edit state (gemini-nano-banana-2.1)
  const [imgPrompt, setImgPrompt] = useState('');
  const [imgAspectRatio, setImgAspectRatio] = useState<'1:1' | '16:9' | '9:16' | '4:3' | '3:4'>('1:1');
  const [imgSize, setImgSize] = useState<'1K' | '2K'>('1K');
  const [sourceImageUrl, setSourceImageUrl] = useState<string | null>(null);
  const [sourceImageMime, setSourceImageMime] = useState<string>('image/png');
  const [imgLoading, setImgLoading] = useState(false);
  const [imgError, setImgError] = useState<string | null>(null);
  const [latestImage, setLatestImage] = useState<MediaAsset | null>(null);
  const imgFileRef = useRef<HTMLInputElement>(null);

  // V5 Image Markup Editor (bounding boxes + annotations -> targeted AI edit prompt)
  const [markupOpen, setMarkupOpen] = useState(false);
  const [markupBoxes, setMarkupBoxes] = useState<
    Array<{ id: string; xPct: number; yPct: number; wPct: number; hPct: number; note: string }>
  >([]);
  const [markupNote, setMarkupNote] = useState('');
  const [dragOrigin, setDragOrigin] = useState<{ x: number; y: number } | null>(null);
  const [dragCurrent, setDragCurrent] = useState<{ x: number; y: number } | null>(null);
  const markupContainerRef = useRef<HTMLDivElement>(null);

  // Video Generation state (gemini-omni-1.2-flash, 16:9 or 9:16)
  const [vidPrompt, setVidPrompt] = useState('');
  const [vidAspectRatio, setVidAspectRatio] = useState<'16:9' | '9:16'>('16:9');
  const [vidDuration, setVidDuration] = useState<'5s' | '10s'>('5s');
  const [vidLoading, setVidLoading] = useState(false);
  const [vidStatusText, setVidStatusText] = useState('');
  const [vidError, setVidError] = useState<string | null>(null);
  const [latestVideo, setLatestVideo] = useState<MediaAsset | null>(null);
  const pollTimerRef = useRef<number | null>(null);

  // Audio Transcription state (gemini-3.5-transcribe)
  const [isRecording, setIsRecording] = useState(false);
  const [recordSeconds, setRecordSeconds] = useState(0);
  const [transcribing, setTranscribing] = useState(false);
  const [transcriptText, setTranscriptText] = useState('');
  const [transcriptError, setTranscriptError] = useState<string | null>(null);
  const [copiedTranscript, setCopiedTranscript] = useState(false);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const recordChunksRef = useRef<Blob[]>([]);
  const recordIntervalRef = useRef<number | null>(null);
  const audioFileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    return () => {
      if (pollTimerRef.current) window.clearTimeout(pollTimerRef.current);
      if (recordIntervalRef.current) window.clearInterval(recordIntervalRef.current);
      if (recorderRef.current && recorderRef.current.state !== 'inactive') {
        recorderRef.current.stop();
      }
    };
  }, []);

  const handleUploadSourceImage = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      onNotify('Vui lòng chọn tệp hình ảnh hợp lệ (PNG, JPG, WebP).');
      e.target.value = '';
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setSourceImageUrl(reader.result);
        setSourceImageMime(file.type || 'image/png');
      }
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const handleGenerateImage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!imgPrompt.trim() || imgLoading) return;
    setImgLoading(true);
    setImgError(null);
    try {
      const sourceBase64 = sourceImageUrl ? sourceImageUrl.split(',')[1] : undefined;
      const result = await generateOrEditImage({
        prompt: imgPrompt.trim(),
        aspectRatio: imgAspectRatio,
        imageSize: imgSize,
        sourceImageBase64: sourceBase64,
        sourceMimeType: sourceImageMime,
      });

      const asset: MediaAsset = {
        id: createId('img'),
        kind: 'image',
        prompt: imgPrompt.trim(),
        model: result.model,
        aspectRatio: result.aspectRatio,
        mimeType: result.mimeType,
        contentUrl: result.imageUrl,
        createdAt: Date.now(),
      };
      await db.media_assets.put(asset);
      await onSaveMediaAsset(asset);
      setLatestImage(asset);
      onNotify(sourceBase64 ? 'Đã chỉnh sửa ảnh thành công.' : 'Đã tạo ảnh mới thành công.');
    } catch (err: unknown) {
      setImgError(err instanceof Error ? err.message : 'Không thể tạo hoặc sửa ảnh.');
    } finally {
      setImgLoading(false);
    }
  };

  const handleGenerateVideo = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!vidPrompt.trim() || vidLoading) return;
    setVidLoading(true);
    setVidError(null);
    setVidStatusText('Đang khởi tạo phiên tạo video với Gemini Omni 1.2 Flash…');

    try {
      const started = await startVideoGeneration({
        prompt: vidPrompt.trim(),
        aspectRatio: vidAspectRatio,
        duration: vidDuration,
      });

      const promptSnapshot = vidPrompt.trim();
      const ratioSnapshot = vidAspectRatio;
      let attempts = 0;

      const poll = async () => {
        attempts += 1;
        setVidStatusText(`Đang kết xuất video ${ratioSnapshot} (${attempts * 5}s)…`);
        try {
          const status = await pollVideoGeneration(started.interactionId);
          if (status.status === 'completed' && status.videoUrl) {
            const asset: MediaAsset = {
              id: createId('vid'),
              kind: 'video',
              prompt: promptSnapshot,
              model: 'gemini-omni-1.2-flash',
              aspectRatio: ratioSnapshot,
              mimeType: status.mimeType || 'video/mp4',
              contentUrl: status.videoUrl,
              createdAt: Date.now(),
            };
            await db.media_assets.put(asset);
            await onSaveMediaAsset(asset);
            setLatestVideo(asset);
            setVidLoading(false);
            setVidStatusText('');
            onNotify('Đã tạo video thành công.');
            return;
          }
          if (status.status === 'failed') {
            setVidError(status.error || 'Quá trình tạo video thất bại.');
            setVidLoading(false);
            setVidStatusText('');
            return;
          }
          if (attempts >= 60) {
            setVidError('Quá thời gian chờ tạo video. Vui lòng thử lại sau.');
            setVidLoading(false);
            setVidStatusText('');
            return;
          }
          pollTimerRef.current = window.setTimeout(poll, 5000);
        } catch (pollErr: unknown) {
          setVidError(pollErr instanceof Error ? pollErr.message : 'Lỗi kiểm tra tiến độ video.');
          setVidLoading(false);
          setVidStatusText('');
        }
      };

      pollTimerRef.current = window.setTimeout(poll, 4000);
    } catch (err: unknown) {
      setVidError(err instanceof Error ? err.message : 'Không thể khởi tạo tạo video.');
      setVidLoading(false);
      setVidStatusText('');
    }
  };

  const runTranscription = async (blob: Blob, label: string) => {
    setTranscribing(true);
    setTranscriptError(null);
    try {
      const audioBase64 = await blobToBase64(blob);
      const result = await transcribeAudioFile({
        audioBase64,
        mimeType: blob.type || 'audio/webm',
      });
      setTranscriptText(result.text);
      if (result.text.trim()) {
        const asset: MediaAsset = {
          id: createId('tr'),
          kind: 'transcript',
          prompt: label,
          model: result.model,
          mimeType: 'text/plain',
          contentUrl: result.text,
          createdAt: Date.now(),
        };
        await db.media_assets.put(asset);
        await onSaveMediaAsset(asset);
        onNotify('Đã chuyển âm thanh thành văn bản.');
      } else {
        setTranscriptError('Không nhận diện được lời nói trong đoạn âm thanh.');
      }
    } catch (err: unknown) {
      setTranscriptError(err instanceof Error ? err.message : 'Không thể chuyển âm thanh.');
    } finally {
      setTranscribing(false);
    }
  };

  const toggleRecording = async () => {
    if (isRecording && recorderRef.current) {
      recorderRef.current.stop();
      setIsRecording(false);
      if (recordIntervalRef.current) {
        window.clearInterval(recordIntervalRef.current);
        recordIntervalRef.current = null;
      }
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const preferredMime = MediaRecorder.isTypeSupported('audio/webm;codecs=opus')
        ? 'audio/webm;codecs=opus'
        : MediaRecorder.isTypeSupported('audio/webm')
          ? 'audio/webm'
          : '';
      const recorder = preferredMime
        ? new MediaRecorder(stream, { mimeType: preferredMime })
        : new MediaRecorder(stream);

      recordChunksRef.current = [];
      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) recordChunksRef.current.push(ev.data);
      };
      recorder.onstop = () => {
        stream.getTracks().forEach((t) => t.stop());
        const blob = new Blob(recordChunksRef.current, {
          type: recorder.mimeType || 'audio/webm',
        });
        if (blob.size > 0) {
          void runTranscription(blob, `Ghi âm micro (${recordSeconds}s)`);
        }
      };

      recorderRef.current = recorder;
      recorder.start();
      setIsRecording(true);
      setRecordSeconds(0);
      setTranscriptError(null);
      recordIntervalRef.current = window.setInterval(() => {
        setRecordSeconds((s) => s + 1);
      }, 1000);
    } catch {
      setTranscriptError('Không thể truy cập micro. Vui lòng cấp quyền micro cho trình duyệt.');
    }
  };

  const handleUploadAudio = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    e.target.value = '';
    await runTranscription(file, file.name);
  };

  const filteredHistory = mediaAssets.filter((a) =>
    tab === 'image' ? a.kind === 'image' : tab === 'video' ? a.kind === 'video' : a.kind === 'transcript',
  );

  const displayImage = latestImage ?? filteredHistory.find((a) => a.kind === 'image') ?? null;
  const displayVideo = latestVideo ?? filteredHistory.find((a) => a.kind === 'video') ?? null;

  return (
    <div className="flex h-full flex-col overflow-hidden bg-[var(--bg-canvas)]">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border-hairline)] px-6 py-4">
        <div>
          <h1 className="text-base font-semibold tracking-tight text-[var(--text-primary)]">
            Studio Media
          </h1>
          <p className="mt-0.5 text-xs text-[var(--text-muted)]">
            Tạo & chỉnh sửa ảnh, tạo video 16:9 / 9:16 và chuyển ghi âm thành văn bản chính xác.
          </p>
        </div>

        <div className="flex items-center gap-1 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-1">
          {[
            { id: 'image' as const, label: 'Ảnh AI', icon: ImageIcon },
            { id: 'video' as const, label: 'Video AI', icon: Film },
            { id: 'transcribe' as const, label: 'Ghi âm -> Chữ', icon: Mic },
          ].map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id)}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                  tab === item.id
                    ? 'bg-[var(--btn-primary-bg)] text-[var(--btn-primary-fg)]'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                <Icon className="h-3.5 w-3.5" strokeWidth={1.75} />
                <span>{item.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Main Content */}
      <div className="min-h-0 flex-1 overflow-y-auto px-6 py-6">
        {/* TAB 1: IMAGE CREATE & EDIT */}
        {tab === 'image' && (
          <div className="mx-auto grid max-w-5xl gap-6 lg:grid-cols-12">
            <form
              onSubmit={handleGenerateImage}
              className="space-y-4 rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-5 lg:col-span-5"
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-[var(--text-primary)]">
                  {sourceImageUrl ? 'Chỉnh sửa ảnh gốc' : 'Tạo ảnh từ văn bản'}
                </span>
                <span className="font-mono text-[11px] text-[var(--text-muted)]">
                  gemini-nano-banana-2.1
                </span>
              </div>

              {/* Optional source image for editing */}
              <div>
                <input
                  ref={imgFileRef}
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={handleUploadSourceImage}
                />
                {sourceImageUrl ? (
                  <div className="relative overflow-hidden rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)]">
                    <img
                      src={sourceImageUrl}
                      alt="Ảnh gốc để chỉnh sửa"
                      className="max-h-40 w-full object-contain"
                    />
                    <button
                      type="button"
                      onClick={() => setSourceImageUrl(null)}
                      aria-label="Gỡ ảnh gốc"
                      className="absolute right-2 top-2 flex h-7 w-7 items-center justify-center rounded-lg bg-black/70 text-white hover:bg-black"
                    >
                      <X className="h-3.5 w-3.5" strokeWidth={1.75} />
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => imgFileRef.current?.click()}
                    className="flex w-full items-center justify-center gap-2 rounded-xl border border-dashed border-[var(--border-strong)] bg-[var(--bg-canvas)] px-3 py-3 text-xs text-[var(--text-secondary)] transition-colors hover:border-[var(--text-primary)] hover:text-[var(--text-primary)]"
                  >
                    <Upload className="h-3.5 w-3.5" strokeWidth={1.75} />
                    <span>Tải ảnh gốc lên để chỉnh sửa (tùy chọn)</span>
                  </button>
                )}
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-medium text-[var(--text-secondary)]">
                  Mô tả hình ảnh hoặc yêu cầu chỉnh sửa
                </label>
                <textarea
                  rows={4}
                  value={imgPrompt}
                  onChange={(e) => setImgPrompt(e.target.value)}
                  placeholder={
                    sourceImageUrl
                      ? 'Ví dụ: Đổi nền thành ánh hoàng hôn tối giản, giữ nguyên chủ thể…'
                      : 'Ví dụ: Không gian làm việc tối giản kiến trúc Nhật Bản, ánh sáng tự nhiên buổi sáng…'
                  }
                  className="w-full resize-none rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-2.5 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1.5 block text-xs text-[var(--text-muted)]">Tỉ lệ khung hình</label>
                  <select
                    aria-label="Tỉ lệ khung hình ảnh"
                    value={imgAspectRatio}
                    onChange={(e) =>
                      setImgAspectRatio(e.target.value as typeof imgAspectRatio)
                    }
                    className="w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2.5 py-2 text-xs text-[var(--text-primary)] focus:outline-none"
                  >
                    <option value="1:1">1:1 (Vuông)</option>
                    <option value="16:9">16:9 (Ngang)</option>
                    <option value="9:16">9:16 (Dọc)</option>
                    <option value="4:3">4:3 (Chuẩn)</option>
                    <option value="3:4">3:4 (Chân dung)</option>
                  </select>
                </div>
                <div>
                  <label className="mb-1.5 block text-xs text-[var(--text-muted)]">Độ phân giải</label>
                  <select
                    aria-label="Độ phân giải ảnh"
                    value={imgSize}
                    onChange={(e) => setImgSize(e.target.value as '1K' | '2K')}
                    className="w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2.5 py-2 text-xs text-[var(--text-primary)] focus:outline-none"
                  >
                    <option value="1K">1K (Nhanh)</option>
                    <option value="2K">2K (Sắc nét)</option>
                  </select>
                </div>
              </div>

              {imgError && (
                <div className="rounded-xl border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs text-red-400">
                  {imgError}
                </div>
              )}

              <button
                type="submit"
                disabled={imgLoading || !imgPrompt.trim()}
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-[var(--btn-primary-bg)] px-4 py-2.5 text-xs font-semibold text-[var(--btn-primary-fg)] transition-opacity hover:opacity-90 disabled:opacity-40"
              >
                {imgLoading ? (
                  <Loader2 className="h-4 w-4 animate-spin" strokeWidth={1.75} />
                ) : (
                  <Wand2 className="h-4 w-4" strokeWidth={1.75} />
                )}
                <span>
                  {imgLoading
                    ? 'Đang xử lý ảnh…'
                    : sourceImageUrl
                      ? 'Chỉnh sửa ảnh'
                      : 'Tạo ảnh ngay'}
                </span>
              </button>
            </form>

            {/* Preview & History */}
            <div className="space-y-4 lg:col-span-7">
              <div className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-5">
                {displayImage ? (
                  <div className="space-y-4">
                    <div
                      ref={markupContainerRef}
                      onMouseDown={(e) => {
                        if (!markupOpen || !markupContainerRef.current) return;
                        const rect = markupContainerRef.current.getBoundingClientRect();
                        const x = ((e.clientX - rect.left) / rect.width) * 100;
                        const y = ((e.clientY - rect.top) / rect.height) * 100;
                        setDragOrigin({ x, y });
                        setDragCurrent({ x, y });
                      }}
                      onMouseMove={(e) => {
                        if (!markupOpen || !dragOrigin || !markupContainerRef.current) return;
                        const rect = markupContainerRef.current.getBoundingClientRect();
                        const x = Math.max(0, Math.min(100, ((e.clientX - rect.left) / rect.width) * 100));
                        const y = Math.max(0, Math.min(100, ((e.clientY - rect.top) / rect.height) * 100));
                        setDragCurrent({ x, y });
                      }}
                      onMouseUp={() => {
                        if (!markupOpen || !dragOrigin || !dragCurrent) return;
                        const xPct = Math.min(dragOrigin.x, dragCurrent.x);
                        const yPct = Math.min(dragOrigin.y, dragCurrent.y);
                        const wPct = Math.abs(dragCurrent.x - dragOrigin.x);
                        const hPct = Math.abs(dragCurrent.y - dragOrigin.y);
                        if (wPct >= 3 && hPct >= 3) {
                          setMarkupBoxes((prev) => [
                            ...prev,
                            {
                              id: createId('box'),
                              xPct: Math.round(xPct),
                              yPct: Math.round(yPct),
                              wPct: Math.round(wPct),
                              hPct: Math.round(hPct),
                              note: markupNote.trim() || `Vùng sửa #${prev.length + 1}`,
                            },
                          ]);
                          setMarkupNote('');
                        }
                        setDragOrigin(null);
                        setDragCurrent(null);
                      }}
                      className={`relative overflow-hidden rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] ${
                        markupOpen ? 'cursor-crosshair select-none' : ''
                      }`}
                    >
                      <img
                        src={displayImage.contentUrl}
                        alt={displayImage.prompt}
                        draggable={false}
                        className="max-h-[420px] w-full object-contain"
                      />
                      {markupBoxes.map((box, idx) => (
                        <div
                          key={box.id}
                          style={{
                            left: `${box.xPct}%`,
                            top: `${box.yPct}%`,
                            width: `${box.wPct}%`,
                            height: `${box.hPct}%`,
                          }}
                          className="pointer-events-none absolute border-2 border-red-500 bg-red-500/15"
                        >
                          <span className="inline-block bg-red-500 px-1.5 py-0.5 text-[10px] font-semibold text-white">
                            #{idx + 1}: {box.note}
                          </span>
                        </div>
                      ))}
                      {dragOrigin && dragCurrent && (
                        <div
                          style={{
                            left: `${Math.min(dragOrigin.x, dragCurrent.x)}%`,
                            top: `${Math.min(dragOrigin.y, dragCurrent.y)}%`,
                            width: `${Math.abs(dragCurrent.x - dragOrigin.x)}%`,
                            height: `${Math.abs(dragCurrent.y - dragOrigin.y)}%`,
                          }}
                          className="pointer-events-none absolute border-2 border-dashed border-amber-400 bg-amber-400/15"
                        />
                      )}
                    </div>
                    {markupOpen && (
                      <div
                        data-testid="studio-image-markup-toolbar"
                        className="space-y-2 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-3 text-xs"
                      >
                        <div className="flex flex-wrap items-center gap-2">
                          <input
                            type="text"
                            value={markupNote}
                            onChange={(e) => setMarkupNote(e.target.value)}
                            placeholder="Ghi chú sửa cho vùng sắp khoanh (VD: Đổi màu nền thành xanh đậm)..."
                            className="min-w-[200px] flex-1 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-2.5 py-1.5 text-xs"
                          />
                          <button
                            type="button"
                            onClick={() => {
                              if (markupBoxes.length === 0) {
                                onNotify('Kéo chuột trên ảnh để khoanh ít nhất 1 vùng cần sửa.');
                                return;
                              }
                              const summary = markupBoxes
                                .map(
                                  (b, idx) =>
                                    `[Vùng #${idx + 1} (${b.xPct}%,${b.yPct}% · ${b.wPct}%x${b.hPct}%): ${b.note}]`,
                                )
                                .join('; ');
                              setSourceImageUrl(displayImage.contentUrl);
                              setSourceImageMime(displayImage.mimeType || 'image/png');
                              setImgPrompt((prev) =>
                                prev.trim()
                                  ? `${prev.trim()}\nChỉnh sửa theo vùng khoanh: ${summary}`
                                  : `Chỉnh sửa ảnh theo các vùng khoanh: ${summary}`,
                              );
                              onNotify('Đã nạp tọa độ khoanh vùng & ghi chú vào ô lệnh sửa ảnh.');
                            }}
                            className="rounded-lg bg-[var(--accent-primary)] px-3 py-1.5 text-xs font-medium text-white"
                          >
                            Áp dụng vào lệnh sửa ({markupBoxes.length})
                          </button>
                          {markupBoxes.length > 0 && (
                            <button
                              type="button"
                              onClick={() => setMarkupBoxes([])}
                              className="rounded-lg border border-[var(--border-hairline)] px-2.5 py-1.5 text-xs text-[var(--text-muted)]"
                            >
                              Xóa vùng
                            </button>
                          )}
                        </div>
                        <p className="text-[11px] text-[var(--text-muted)]">
                          Kéo chuột trực tiếp trên ảnh phía trên để khoanh vùng cần AI chỉnh sửa chính xác.
                        </p>
                      </div>
                    )}
                    <p className="text-xs text-[var(--text-secondary)]">{displayImage.prompt}</p>
                    <div className="flex flex-wrap items-center gap-2">
                      {activePage && (
                        <button
                          type="button"
                          onClick={() =>
                            onInsertIntoDocument(
                              `![${displayImage.prompt.slice(0, 60)}](${displayImage.contentUrl})`,
                              'Chèn ảnh từ Studio Media',
                            )
                          }
                          className="inline-flex items-center gap-1.5 rounded-full bg-[var(--btn-primary-bg)] px-3.5 py-1.5 text-xs font-semibold text-[var(--btn-primary-fg)] transition-opacity hover:opacity-90"
                        >
                          <Plus className="h-3.5 w-3.5" strokeWidth={2} />
                          <span>Thêm vào tài liệu</span>
                        </button>
                      )}
                      <button
                        type="button"
                        data-testid="studio-image-markup-toggle"
                        onClick={() => setMarkupOpen((v) => !v)}
                        className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs transition-colors ${
                          markupOpen
                            ? 'border-[var(--accent-primary)] bg-[var(--accent-primary)]/12 text-[var(--accent-primary)]'
                            : 'border-[var(--border-hairline)] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]'
                        }`}
                      >
                        <PenTool className="h-3.5 w-3.5" strokeWidth={1.75} />
                        <span>{markupOpen ? 'Đóng khoanh vùng' : 'Khoanh vùng sửa (Markup)'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setSourceImageUrl(displayImage.contentUrl);
                          setSourceImageMime(displayImage.mimeType || 'image/png');
                        }}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-hairline)] px-3 py-1.5 text-xs text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
                      >
                        <Wand2 className="h-3.5 w-3.5" strokeWidth={1.75} />
                        <span>Sửa ảnh này</span>
                      </button>
                      <a
                        href={displayImage.contentUrl}
                        download={`ron-sho-image-${displayImage.id}.png`}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-hairline)] px-3 py-1.5 text-xs text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
                      >
                        <Download className="h-3.5 w-3.5" strokeWidth={1.75} />
                        <span>Tải xuống</span>
                      </a>
                    </div>
                  </div>
                ) : (
                  <div className="flex flex-col items-center justify-center py-20 text-center">
                    <ImageIcon className="h-8 w-8 text-[var(--text-muted)]" strokeWidth={1.5} />
                    <p className="mt-3 text-sm font-medium text-[var(--text-primary)]">
                      Chưa có ảnh nào được tạo
                    </p>
                    <p className="mt-1 max-w-xs text-xs text-[var(--text-muted)]">
                      Nhập mô tả bên trái hoặc tải lên một bức ảnh để chỉnh sửa bằng Nano Banana 2.1.
                    </p>
                  </div>
                )}
              </div>

              {filteredHistory.length > 1 && (
                <div className="grid grid-cols-3 gap-2.5 sm:grid-cols-4">
                  {filteredHistory.slice(0, 8).map((item) => (
                    <div
                      key={item.id}
                      className="group relative overflow-hidden rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)]"
                    >
                      <button
                        type="button"
                        onClick={() => setLatestImage(item)}
                        className="block aspect-square w-full"
                      >
                        <img
                          src={item.contentUrl}
                          alt={item.prompt}
                          className="h-full w-full object-cover"
                        />
                      </button>
                      <button
                        type="button"
                        onClick={() => onDeleteMediaAsset(item.id)}
                        aria-label="Xóa ảnh"
                        className="absolute right-1.5 top-1.5 hidden h-6 w-6 items-center justify-center rounded-md bg-black/70 text-white group-hover:flex"
                      >
                        <Trash2 className="h-3 w-3" strokeWidth={1.75} />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {/* TAB 2: VIDEO GENERATION (gemini-omni-1.2-flash, 16:9 or 9:16) */}
        {tab === 'video' && (
          <div className="mx-auto grid max-w-5xl gap-6 lg:grid-cols-12">
            <form
              onSubmit={handleGenerateVideo}
              className="space-y-4 rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-5 lg:col-span-5"
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-[var(--text-primary)]">
                  Tạo video từ văn bản
                </span>
                <span className="font-mono text-[11px] text-[var(--text-muted)]">
                  gemini-omni-1.2-flash
                </span>
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-medium text-[var(--text-secondary)]">
                  Mô tả cảnh quay & chuyển động camera
                </label>
                <textarea
                  rows={5}
                  value={vidPrompt}
                  onChange={(e) => setVidPrompt(e.target.value)}
                  placeholder="Ví dụ: Cảnh quay điện ảnh slow-motion góc rộng một tách cà phê bốc khói trên bàn gỗ cạnh cửa sổ mưa…"
                  className="w-full resize-none rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-2.5 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none"
                />
              </div>

              <div>
                <label className="mb-1.5 block text-xs text-[var(--text-muted)]">
                  Khung hình video (bắt buộc 16:9 hoặc 9:16)
                </label>
                <div className="grid grid-cols-2 gap-2">
                  {[
                    { id: '16:9' as const, label: '16:9 Ngang' },
                    { id: '9:16' as const, label: '9:16 Dọc' },
                  ].map((r) => (
                    <button
                      key={r.id}
                      type="button"
                      onClick={() => setVidAspectRatio(r.id)}
                      className={`rounded-xl border px-3 py-2 text-xs font-medium transition-colors ${
                        vidAspectRatio === r.id
                          ? 'border-[var(--text-primary)] bg-[var(--bg-active)] text-[var(--text-primary)]'
                          : 'border-[var(--border-hairline)] bg-[var(--bg-canvas)] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]'
                      }`}
                    >
                      {r.label}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="mb-1.5 block text-xs text-[var(--text-muted)]">Thời lượng</label>
                <div className="grid grid-cols-2 gap-2">
                  {(['5s', '10s'] as const).map((d) => (
                    <button
                      key={d}
                      type="button"
                      onClick={() => setVidDuration(d)}
                      className={`rounded-xl border px-3 py-2 text-xs font-medium transition-colors ${
                        vidDuration === d
                          ? 'border-[var(--text-primary)] bg-[var(--bg-active)] text-[var(--text-primary)]'
                          : 'border-[var(--border-hairline)] bg-[var(--bg-canvas)] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]'
                      }`}
                    >
                      {d === '5s' ? '5 giây' : '10 giây'}
                    </button>
                  ))}
                </div>
              </div>

              {vidStatusText && (
                <div className="flex items-center gap-2 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-2.5 text-xs text-[var(--text-secondary)]">
                  <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin" strokeWidth={1.75} />
                  <span>{vidStatusText}</span>
                </div>
              )}

              {vidError && (
                <div className="rounded-xl border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs text-red-400">
                  {vidError}
                </div>
              )}

              <button
                type="submit"
                disabled={vidLoading || !vidPrompt.trim()}
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-[var(--btn-primary-bg)] px-4 py-2.5 text-xs font-semibold text-[var(--btn-primary-fg)] transition-opacity hover:opacity-90 disabled:opacity-40"
              >
                {vidLoading ? (
                  <Loader2 className="h-4 w-4 animate-spin" strokeWidth={1.75} />
                ) : (
                  <Film className="h-4 w-4" strokeWidth={1.75} />
                )}
                <span>{vidLoading ? 'Đang tạo video…' : 'Tạo video ngay'}</span>
              </button>
            </form>

            <div className="space-y-4 lg:col-span-7">
              <div className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-5">
                {displayVideo ? (
                  <div className="space-y-4">
                    <div className="overflow-hidden rounded-xl border border-[var(--border-hairline)] bg-black">
                      <video
                        src={displayVideo.contentUrl}
                        controls
                        className="max-h-[440px] w-full"
                      />
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="text-xs text-[var(--text-secondary)]">
                        {displayVideo.prompt} · {displayVideo.aspectRatio || '16:9'}
                      </p>
                      <a
                        href={displayVideo.contentUrl}
                        download={`ron-sho-video-${displayVideo.id}.mp4`}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-hairline)] px-3 py-1.5 text-xs text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
                      >
                        <Download className="h-3.5 w-3.5" strokeWidth={1.75} />
                        <span>Tải .mp4</span>
                      </a>
                    </div>
                  </div>
                ) : (
                  <div className="flex flex-col items-center justify-center py-20 text-center">
                    <Film className="h-8 w-8 text-[var(--text-muted)]" strokeWidth={1.5} />
                    <p className="mt-3 text-sm font-medium text-[var(--text-primary)]">
                      Chưa có video nào được tạo
                    </p>
                    <p className="mt-1 max-w-xs text-xs text-[var(--text-muted)]">
                      Chọn khung hình 16:9 (ngang) hoặc 9:16 (dọc) và mô tả cảnh quay để kết xuất video bằng Gemini Omni 1.2 Flash.
                    </p>
                  </div>
                )}
              </div>
            </div>
          </div>
        )}

        {/* TAB 3: AUDIO TRANSCRIPTION (gemini-3.5-transcribe) */}
        {tab === 'transcribe' && (
          <div className="mx-auto max-w-3xl space-y-5">
            <div className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-6">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-sm font-semibold text-[var(--text-primary)]">
                    Ghi âm & Chuyển giọng nói thành văn bản
                  </h2>
                  <p className="mt-0.5 text-xs text-[var(--text-muted)]">
                    Ghi âm trực tiếp từ micro hoặc tải tệp âm thanh lên để chép lời chính xác bằng{' '}
                    <span className="font-mono">gemini-3.5-transcribe</span>.
                  </p>
                </div>

                <div className="flex items-center gap-2">
                  <input
                    ref={audioFileRef}
                    type="file"
                    accept="audio/*"
                    className="hidden"
                    onChange={handleUploadAudio}
                  />
                  <button
                    type="button"
                    onClick={() => audioFileRef.current?.click()}
                    disabled={transcribing || isRecording}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3.5 py-2 text-xs font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] disabled:opacity-40"
                  >
                    <Upload className="h-3.5 w-3.5" strokeWidth={1.75} />
                    <span>Tải tệp âm thanh</span>
                  </button>

                  <button
                    type="button"
                    onClick={toggleRecording}
                    disabled={transcribing}
                    className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-semibold transition-opacity ${
                      isRecording
                        ? 'bg-red-500 text-white hover:bg-red-600'
                        : 'bg-[var(--btn-primary-bg)] text-[var(--btn-primary-fg)] hover:opacity-90'
                    }`}
                  >
                    {isRecording ? (
                      <>
                        <Square className="h-3.5 w-3.5 fill-current" strokeWidth={1.75} />
                        <span className="font-mono tabular-nums">Dừng ghi âm ({recordSeconds}s)</span>
                      </>
                    ) : (
                      <>
                        <Mic className="h-3.5 w-3.5" strokeWidth={1.75} />
                        <span>Bắt đầu ghi âm</span>
                      </>
                    )}
                  </button>
                </div>
              </div>

              {transcribing && (
                <div className="mt-4 flex items-center gap-2 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3.5 py-3 text-xs text-[var(--text-secondary)]">
                  <Loader2 className="h-4 w-4 animate-spin" strokeWidth={1.75} />
                  <span>Đang chuyển đổi âm thanh thành văn bản…</span>
                </div>
              )}

              {transcriptError && (
                <div className="mt-4 rounded-xl border border-red-500/30 bg-red-500/10 px-3.5 py-2.5 text-xs text-red-400">
                  {transcriptError}
                </div>
              )}

              {transcriptText && (
                <div className="mt-5 space-y-3">
                  <textarea
                    rows={6}
                    value={transcriptText}
                    onChange={(e) => setTranscriptText(e.target.value)}
                    className="w-full rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-3.5 text-sm leading-relaxed text-[var(--text-primary)] focus:outline-none"
                  />
                  <div className="flex flex-wrap items-center gap-2">
                    {activePage && (
                      <button
                        type="button"
                        onClick={() =>
                          onInsertIntoDocument(transcriptText, 'Chèn bản chép lời âm thanh')
                        }
                        className="inline-flex items-center gap-1.5 rounded-full bg-[var(--btn-primary-bg)] px-3.5 py-1.5 text-xs font-semibold text-[var(--btn-primary-fg)] hover:opacity-90"
                      >
                        <Plus className="h-3.5 w-3.5" strokeWidth={2} />
                        <span>Thêm vào tài liệu</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        navigator.clipboard.writeText(transcriptText);
                        setCopiedTranscript(true);
                        window.setTimeout(() => setCopiedTranscript(false), 1800);
                      }}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-hairline)] px-3 py-1.5 text-xs text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
                    >
                      {copiedTranscript ? (
                        <Check className="h-3.5 w-3.5 text-emerald-500" strokeWidth={1.75} />
                      ) : (
                        <Copy className="h-3.5 w-3.5" strokeWidth={1.75} />
                      )}
                      <span>{copiedTranscript ? 'Đã chép' : 'Chép văn bản'}</span>
                    </button>
                  </div>
                </div>
              )}
            </div>

            {/* Recent Transcripts */}
            {filteredHistory.length > 0 && (
              <div className="space-y-2">
                <h3 className="text-xs font-medium text-[var(--text-muted)]">Bản chép lời gần đây</h3>
                {filteredHistory.slice(0, 6).map((item) => (
                  <div
                    key={item.id}
                    className="flex items-start justify-between gap-3 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-3.5"
                  >
                    <button
                      type="button"
                      onClick={() => setTranscriptText(item.contentUrl)}
                      className="min-w-0 flex-1 text-left"
                    >
                      <div className="flex items-center gap-2 text-[11px] text-[var(--text-muted)]">
                        <span>{item.prompt}</span>
                        <span>·</span>
                        <span>{formatViDateTime(item.createdAt)}</span>
                      </div>
                      <p className="mt-1 line-clamp-2 text-xs text-[var(--text-primary)]">
                        {item.contentUrl}
                      </p>
                    </button>
                    <button
                      type="button"
                      onClick={() => onDeleteMediaAsset(item.id)}
                      aria-label="Xóa bản chép lời"
                      className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-[var(--text-muted)] hover:bg-[var(--bg-hover)] hover:text-red-400"
                    >
                      <Trash2 className="h-3.5 w-3.5" strokeWidth={1.75} />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
