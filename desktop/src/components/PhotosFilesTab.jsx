import React, { useRef, useState } from 'react';
import {
  ArrowLeft,
  Check,
  Copy,
  Download,
  File as FileIcon,
  FileText,
  Film,
  Folder,
  FolderOpen,
  Image as ImageIcon,
  Music,
  Play,
  RefreshCw,
  Upload,
} from 'lucide-react';
import { formatBytes, formatVideoDuration, isVideoEntry } from '../utils/formatters.js';

export default function PhotosFilesTab({
  connected,
  api,
  mediaSubTab,
  setMediaSubTab,
  photos,
  photosTotal,
  photosHasMore,
  photosPermOk,
  photosLoading,
  selectedPhotoIds,
  setSelectedPhotoIds,
  videos,
  videosTotal,
  videosHasMore,
  videosPermOk,
  videosLoading,
  selectedVideoIds,
  setSelectedVideoIds,
  filesCategory,
  filesPath,
  filesParentPath,
  filesEntries,
  filesAllGranted,
  filesPermNeeded,
  filesLoading,
  filesError,
  selectedFileKeys,
  setSelectedFileKeys,
  transfers,
  onClearFinishedTransfers,
  photosScrollRef,
  photosSentinelRef,
  videosSentinelRef,
  onLoadPhotos,
  onLoadVideos,
  onLoadFiles,
  onOpenDownloads,
  onSendFileToPhone,
  onDropFiles,
  onDownloadSelectedVideos,
  onDownloadSelectedPhotos,
  onDownloadSelectedFiles,
  onRevealFile,
  onTogglePhotoSelected,
  onOpenPhoto,
  onToggleVideoSelected,
  onOpenVideo,
  onOpenFolderEntry,
  onToggleFileSelected,
  onPullSingleFile,
}) {
  const [isDraggingFiles, setIsDraggingFiles] = useState(false);
  const dragCounterRef = useRef(0);

  const handleDragEnter = (e) => {
    e.preventDefault();
    e.stopPropagation();
    dragCounterRef.current += 1;
    if (e.dataTransfer?.types?.includes('Files')) {
      setIsDraggingFiles(true);
    }
  };

  const handleDragLeave = (e) => {
    e.preventDefault();
    e.stopPropagation();
    dragCounterRef.current -= 1;
    if (dragCounterRef.current <= 0) {
      dragCounterRef.current = 0;
      setIsDraggingFiles(false);
    }
  };

  const handleDragOver = (e) => {
    e.preventDefault();
    e.stopPropagation();
  };

  const handleDrop = async (e) => {
    e.preventDefault();
    e.stopPropagation();
    dragCounterRef.current = 0;
    setIsDraggingFiles(false);
    await onDropFiles(e);
  };

  return (
    <div
      ref={photosScrollRef}
      className={`content scrollable dropzone-wrap ${isDraggingFiles ? 'drag-active' : ''}`}
      onDragEnter={handleDragEnter}
      onDragLeave={handleDragLeave}
      onDragOver={handleDragOver}
      onDrop={handleDrop}
    >
      {isDraggingFiles && (
        <div className="dropzone-overlay">
          <Upload size={34} />
          <div style={{ fontSize: 16, fontWeight: 700 }}>Drop files to send to your phone</div>
          <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
            Streams straight over Wi-Fi / Tailscale · No size limit · Works with screen OFF
          </div>
        </div>
      )}

      <div className="card" style={{ marginBottom: 14 }}>
        <div className="device-row" style={{ flexWrap: 'wrap', gap: 10 }}>
          <div>
            <h3 style={{ fontSize: 15 }}>Phone Photos &amp; Files</h3>
            <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 2 }}>
              {connected
                ? 'Drag & drop files here to send · Multi-select to download · Works with screen OFF'
                : 'Connect your phone to browse photos, folders, or stream large files'}
            </div>
          </div>
          <div className="row-sm" style={{ flexWrap: 'wrap' }}>
            <button
              className="btn btn-sm"
              onClick={() =>
                mediaSubTab === 'photos'
                  ? onLoadPhotos(0)
                  : mediaSubTab === 'videos'
                    ? onLoadVideos(0)
                    : onLoadFiles(filesCategory, filesPath)
              }
              disabled={
                !connected ||
                (mediaSubTab === 'photos' ? photosLoading : mediaSubTab === 'videos' ? videosLoading : filesLoading)
              }
            >
              <RefreshCw size={13} /> Refresh
            </button>
            <button
              className="btn btn-sm"
              onClick={onOpenDownloads}
              title="Open ~/Downloads/DroidLink"
            >
              <FolderOpen size={13} /> Open Folder
            </button>
            <button
              className="btn btn-sm"
              onClick={() => api?.sendCommand('clipboard_get', {})}
              disabled={!connected}
            >
              <Copy size={13} /> Pull Clipboard
            </button>
            <button
              className="btn btn-primary btn-sm"
              onClick={onSendFileToPhone}
              disabled={!connected}
            >
              <Upload size={13} /> Send Files to Phone
            </button>
          </div>
        </div>

        <div className="row-sm" style={{ marginTop: 12, flexWrap: 'wrap', justifyContent: 'space-between' }}>
          <div className="row-sm">
            <button
              className={`btn btn-sm ${mediaSubTab === 'photos' ? 'btn-primary' : ''}`}
              onClick={() => setMediaSubTab('photos')}
            >
              <ImageIcon size={13} /> Photos {photosTotal > 0 ? `(${photosTotal})` : ''}
            </button>
            <button
              className={`btn btn-sm ${mediaSubTab === 'videos' ? 'btn-primary' : ''}`}
              onClick={() => setMediaSubTab('videos')}
            >
              <Film size={13} /> Videos {videosTotal > 0 ? `(${videosTotal})` : ''}
            </button>
            <button
              className={`btn btn-sm ${mediaSubTab === 'files' ? 'btn-primary' : ''}`}
              onClick={() => setMediaSubTab('files')}
            >
              <Folder size={13} /> Phone Files
            </button>
          </div>

          {mediaSubTab === 'videos' && videos.length > 0 && (
            <div className="row-sm">
              <button
                className="btn btn-sm"
                onClick={() =>
                  setSelectedVideoIds(
                    selectedVideoIds.length === videos.length ? [] : videos.map((v) => v.id)
                  )
                }
              >
                {selectedVideoIds.length === videos.length ? 'Clear Selection' : `Select All (${videos.length})`}
              </button>
              {selectedVideoIds.length > 0 && (
                <button
                  className="btn btn-primary btn-sm"
                  onClick={onDownloadSelectedVideos}
                >
                  <Download size={13} /> Download Selected ({selectedVideoIds.length})
                </button>
              )}
            </div>
          )}

          {mediaSubTab === 'photos' && photos.length > 0 && (
            <div className="row-sm">
              <button
                className="btn btn-sm"
                onClick={() =>
                  setSelectedPhotoIds(
                    selectedPhotoIds.length === photos.length ? [] : photos.map((p) => p.id)
                  )
                }
              >
                {selectedPhotoIds.length === photos.length ? 'Clear Selection' : `Select All (${photos.length})`}
              </button>
              {selectedPhotoIds.length > 0 && (
                <button
                  className="btn btn-primary btn-sm"
                  onClick={onDownloadSelectedPhotos}
                >
                  <Download size={13} /> Download Selected ({selectedPhotoIds.length})
                </button>
              )}
            </div>
          )}

          {mediaSubTab === 'files' && selectedFileKeys.length > 0 && (
            <div className="row-sm">
              <button className="btn btn-sm" onClick={() => setSelectedFileKeys([])}>
                Clear
              </button>
              <button
                className="btn btn-primary btn-sm"
                onClick={onDownloadSelectedFiles}
              >
                <Download size={13} /> Download Selected ({selectedFileKeys.length})
              </button>
            </div>
          )}
        </div>
      </div>

      {transfers.length > 0 && (
        <div className="card stack-sm" style={{ marginBottom: 16 }}>
          <div className="device-row">
            <h3 style={{ fontSize: 14 }}>Live Transfers</h3>
            <button
              className="btn btn-sm"
              onClick={onClearFinishedTransfers}
            >
              Clear Finished
            </button>
          </div>
          <div className="transfer-list">
            {transfers.map((t) => {
              const total = Number(t.total) || 0;
              const doneBytes = Number(t.transferred) || 0;
              const pct = t.done && !t.error
                ? 100
                : total > 0
                  ? Math.min(99, Math.round((doneBytes / total) * 100))
                  : 0;
              return (
                <div key={t.transferId} className="transfer-row">
                  <div className="device-row" style={{ gap: 8 }}>
                    <div className="row-sm" style={{ minWidth: 0, flex: 1 }}>
                      <span className={`transfer-dir ${t.direction === 'to_phone' ? 'out' : 'in'}`}>
                        {t.direction === 'to_phone' ? 'Mac → Phone' : 'Phone → Mac'}
                      </span>
                      <span className="dash-preview" style={{ fontWeight: 600, fontSize: 13 }}>
                        {t.name}
                      </span>
                    </div>
                    <span style={{ fontSize: 11.5, color: t.error ? '#b91c1c' : 'var(--text-muted)', flexShrink: 0, display: 'flex', alignItems: 'center', gap: 8 }}>
                      <span>
                        {t.error
                          ? `Error: ${t.error}`
                          : total > 0
                            ? `${formatBytes(doneBytes)} / ${formatBytes(total)} · ${pct}%`
                            : t.done
                              ? `${formatBytes(doneBytes)} · Done`
                              : formatBytes(doneBytes)}
                      </span>
                      {t.done && !t.error && t.direction === 'to_mac' && (
                        <button
                          className="btn btn-sm"
                          style={{ padding: '2px 8px', fontSize: 11 }}
                          onClick={() => onRevealFile(t.savedPath)}
                        >
                          Show in Finder
                        </button>
                      )}
                    </span>
                  </div>
                  <div className="transfer-track">
                    <div
                      className={`transfer-fill ${t.error ? 'err' : t.done ? 'done' : ''}`}
                      style={{ width: `${Math.max(t.done ? 100 : 2, pct)}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {mediaSubTab === 'photos' ? (
        !photosPermOk ? (
          <div className="empty-state" style={{ height: 'auto', padding: 48 }}>
            <ImageIcon size={32} />
            <h3>Photos Permission Needed</h3>
            <p style={{ fontSize: 13, maxWidth: 360 }}>
              Open <strong>DroidLink</strong> on your phone and tap <strong>SMS, Call &amp; Camera</strong> inside <strong>SETUP</strong> to allow reading photos.
            </p>
            <button className="btn btn-primary btn-sm" onClick={() => onLoadPhotos(0)}>
              Retry
            </button>
          </div>
        ) : photos.length === 0 ? (
          <div className="empty-state" style={{ height: 'auto', padding: 48 }}>
            <ImageIcon size={32} />
            <h3>{photosLoading ? 'Loading photos from phone...' : 'No photos loaded yet'}</h3>
            <p style={{ fontSize: 13 }}>
              {connected ? 'Click Refresh to pull recent photos from your phone.' : 'Connect your phone over Wi-Fi or Tailscale first.'}
            </p>
          </div>
        ) : (
          <>
            <div className="photo-grid">
              {photos.map((p) => {
                const isSel = selectedPhotoIds.includes(p.id);
                return (
                  <div
                    key={p.id}
                    className={`photo-tile ${isSel ? 'selected' : ''}`}
                    onClick={(e) => (selectedPhotoIds.length > 0 ? onTogglePhotoSelected(p.id, e) : onOpenPhoto(p))}
                    title={p.name}
                    role="button"
                    tabIndex={0}
                  >
                    <button
                      type="button"
                      className={`photo-check ${isSel ? 'checked' : ''}`}
                      onClick={(e) => onTogglePhotoSelected(p.id, e)}
                      title={isSel ? 'Unselect' : 'Select for batch download'}
                    >
                      {isSel && <Check size={12} strokeWidth={3} />}
                    </button>
                    {p.thumb ? (
                      <img
                        src={`data:image/jpeg;base64,${p.thumb}`}
                        alt={p.name}
                        className="photo-thumb"
                        loading="lazy"
                      />
                    ) : (
                      <div className="photo-thumb-fallback">
                        <ImageIcon size={22} />
                      </div>
                    )}
                    <span className="photo-caption">{p.name}</span>
                  </div>
                );
              })}
            </div>
            {photosHasMore && (
              <div
                ref={photosSentinelRef}
                style={{
                  display: 'flex',
                  justifyContent: 'center',
                  alignItems: 'center',
                  gap: 8,
                  marginTop: 18,
                  padding: '10px 0',
                  fontSize: 12.5,
                  color: 'var(--text-muted)',
                }}
              >
                <RefreshCw size={13} />
                <span>
                  {photosLoading
                    ? 'Loading more photos...'
                    : `Scroll for more (${photosTotal - photos.length} remaining)`}
                </span>
              </div>
            )}
          </>
        )
      ) : mediaSubTab === 'videos' ? (
        !videosPermOk ? (
          <div className="empty-state" style={{ height: 'auto', padding: 48 }}>
            <Film size={32} />
            <h3>Videos Permission Needed</h3>
            <p style={{ fontSize: 13, maxWidth: 360 }}>
              Open <strong>DroidLink</strong> on your phone and tap <strong>SMS, Call &amp; Camera</strong> inside <strong>SETUP</strong> to allow reading videos.
            </p>
            <button className="btn btn-primary btn-sm" onClick={() => onLoadVideos(0)}>
              Retry
            </button>
          </div>
        ) : videos.length === 0 ? (
          <div className="empty-state" style={{ height: 'auto', padding: 48 }}>
            <Film size={32} />
            <h3>{videosLoading ? 'Loading videos from phone...' : 'No videos loaded yet'}</h3>
            <p style={{ fontSize: 13 }}>
              {connected
                ? 'Click Refresh to pull videos with thumbnails from your phone (also make sure the latest APK is installed).'
                : 'Connect your phone over Wi-Fi or Tailscale first.'}
            </p>
          </div>
        ) : (
          <>
            <div className="photo-grid">
              {videos.map((v) => {
                const isSel = selectedVideoIds.includes(v.id);
                return (
                  <div
                    key={v.id}
                    className={`photo-tile ${isSel ? 'selected' : ''}`}
                    onClick={(e) => (selectedVideoIds.length > 0 ? onToggleVideoSelected(v.id, e) : onOpenVideo(v))}
                    title={v.name}
                    role="button"
                    tabIndex={0}
                  >
                    <button
                      type="button"
                      className={`photo-check ${isSel ? 'checked' : ''}`}
                      onClick={(e) => onToggleVideoSelected(v.id, e)}
                      title={isSel ? 'Unselect' : 'Select for batch download'}
                    >
                      {isSel && <Check size={12} strokeWidth={3} />}
                    </button>
                    {v.thumb ? (
                      <img
                        src={`data:image/jpeg;base64,${v.thumb}`}
                        alt={v.name}
                        className="photo-thumb"
                        loading="lazy"
                      />
                    ) : (
                      <div className="photo-thumb-fallback">
                        <Film size={24} />
                      </div>
                    )}
                    <span className="video-play-badge">
                      <Play size={16} fill="#fff" />
                    </span>
                    {v.durationMs > 0 && (
                      <span className="video-duration-pill">{formatVideoDuration(v.durationMs)}</span>
                    )}
                    <span className="photo-caption">{v.name}</span>
                  </div>
                );
              })}
            </div>
            {videosHasMore && (
              <div
                ref={videosSentinelRef}
                style={{
                  display: 'flex',
                  justifyContent: 'center',
                  alignItems: 'center',
                  gap: 8,
                  marginTop: 18,
                  padding: '10px 0',
                  fontSize: 12.5,
                  color: 'var(--text-muted)',
                }}
              >
                <RefreshCw size={13} />
                <span>
                  {videosLoading
                    ? 'Loading more videos...'
                    : `Scroll for more (${videosTotal - videos.length} remaining)`}
                </span>
              </div>
            )}
          </>
        )
      ) : (
        <div className="card stack-sm">
          <div className="row-sm" style={{ flexWrap: 'wrap', gap: 6 }}>
            {[
              { id: 'storage', label: 'All Storage', path: '' },
              { id: 'downloads', label: 'Downloads', path: 'Download' },
              { id: 'documents', label: 'Documents', path: 'Documents' },
              { id: 'videos', label: 'Videos', path: '' },
              { id: 'audio', label: 'Audio', path: '' },
            ].map((c) => {
              const isCatActive =
                c.id === 'documents'
                  ? filesCategory === 'storage' && filesPath.startsWith('Documents')
                  : c.id === 'downloads'
                    ? filesCategory === 'downloads' || (filesCategory === 'storage' && filesPath.startsWith('Download'))
                    : filesCategory === c.id && !(c.id === 'storage' && (filesPath.startsWith('Documents') || filesPath.startsWith('Download')));
              return (
                <button
                  key={c.id}
                  className={`btn btn-sm ${isCatActive ? 'btn-primary' : ''}`}
                  onClick={() => {
                    if (c.id === 'documents') onLoadFiles('storage', 'Documents');
                    else if (c.id === 'downloads') onLoadFiles(filesAllGranted ? 'storage' : 'downloads', filesAllGranted ? 'Download' : '');
                    else onLoadFiles(c.id, '');
                  }}
                >
                  {c.label}
                </button>
              );
            })}
          </div>

          {filesCategory === 'storage' && (
            <div className="row-sm" style={{ gap: 8, padding: '6px 10px', borderRadius: 10, background: 'rgba(246, 239, 233, 0.7)' }}>
              <button
                className="btn btn-sm"
                disabled={!filesPath || !connected}
                onClick={() => onLoadFiles('storage', filesParentPath)}
              >
                <ArrowLeft size={13} /> Up
              </button>
              <span className="mono" style={{ fontSize: 12, color: 'var(--text-muted)', wordBreak: 'break-all' }}>
                /Phone/{filesPath}
              </span>
            </div>
          )}

          {!filesAllGranted && (filesCategory === 'storage' || filesCategory === 'downloads') && (
            <div className="note-box">
              To browse <strong>all folders, PDFs, ZIPs, APKs &amp; WhatsApp files</strong> directly from your Mac, open <strong>DroidLink</strong> on your phone → <strong>Setup</strong> → tap <strong>Allow All Files Access</strong>.
              Meanwhile, <strong>Videos</strong>, <strong>Audio</strong>, and files you send from your phone already work right away!
            </div>
          )}

          {filesPermNeeded && (
            <div className="note-box">
              Tap <strong>SMS, Call &amp; Camera</strong> in <strong>DroidLink</strong> on your phone to allow reading {filesCategory}.
            </div>
          )}

          {filesError && <div style={{ color: '#b91c1c', fontSize: 12.5 }}>{filesError}</div>}

          {filesLoading ? (
            <div style={{ padding: 28, textAlign: 'center', color: 'var(--text-muted)', fontSize: 13 }}>
              Loading files from phone...
            </div>
          ) : filesEntries.length === 0 ? (
            <div style={{ padding: 28, textAlign: 'center', color: 'var(--text-muted)', fontSize: 13 }}>
              {connected ? 'No files in this folder yet.' : 'Connect your phone to browse files.'}
            </div>
          ) : (
            <div className="file-list">
              {filesEntries.map((en) => {
                const key = en.id || en.path || en.name;
                const isSel = selectedFileKeys.includes(key);
                const mime = en.mimeType || '';
                const Icon = en.isDir
                  ? Folder
                  : mime.startsWith('video/')
                    ? Film
                    : mime.startsWith('audio/')
                      ? Music
                      : mime.startsWith('image/')
                        ? ImageIcon
                        : mime.includes('pdf') || mime.startsWith('text/')
                          ? FileText
                          : FileIcon;
                return (
                  <div
                    key={key}
                    className={`file-row ${isSel ? 'selected' : ''}`}
                    onClick={() => (en.isDir ? onOpenFolderEntry(en) : onToggleFileSelected(key))}
                  >
                    <div className="row-sm" style={{ minWidth: 0, flex: 1 }}>
                      {!en.isDir ? (
                        <button
                          type="button"
                          className={`file-check ${isSel ? 'checked' : ''}`}
                          onClick={(e) => onToggleFileSelected(key, e)}
                        >
                          {isSel && <Check size={11} strokeWidth={3} />}
                        </button>
                      ) : (
                        <span style={{ width: 20, flexShrink: 0 }} />
                      )}
                      <span className={`file-icon-box ${en.isDir ? 'dir' : ''}`}>
                        <Icon size={15} />
                      </span>
                      <div style={{ minWidth: 0 }}>
                        <div className="dash-preview" style={{ fontWeight: 600, fontSize: 13, color: 'var(--text)' }}>
                          {en.name}
                        </div>
                        <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                          {en.isDir
                            ? `${en.itemCount || 0} item(s)`
                            : `${formatBytes(en.size)}${en.modified ? ` · ${new Date(en.modified).toLocaleDateString()}` : ''}`}
                        </div>
                      </div>
                    </div>
                    {en.isDir ? (
                      <button
                        className="btn btn-sm"
                        onClick={(e) => {
                          e.stopPropagation();
                          onOpenFolderEntry(en);
                        }}
                      >
                        Open
                      </button>
                    ) : (
                      <div className="row-sm" style={{ gap: 6, flexShrink: 0 }}>
                        {isVideoEntry(en) && (
                          <button
                            className="btn btn-sm"
                            onClick={(e) => {
                              e.stopPropagation();
                              onOpenVideo(en);
                            }}
                          >
                            <Play size={12} /> Play
                          </button>
                        )}
                        <button
                          className="btn btn-sm btn-primary"
                          onClick={(e) => {
                            e.stopPropagation();
                            onPullSingleFile(en);
                          }}
                        >
                          <Download size={12} /> Download
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
