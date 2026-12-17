import { useEffect, useRef, useState } from 'react';
import { Send, Paperclip, FileText, Download, X } from 'lucide-react';
import { meetingAPI } from '../services/api';

function formatBytes(bytes) {
  if (!bytes) return '';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function AuthenticatedImage({ fileUrl, alt }) {
  const [srcUrl, setSrcUrl] = useState('');

  useEffect(() => {
    let active = true;
    let createdUrl = '';

    meetingAPI
      .downloadFileByUrl(fileUrl, { inline: true })
      .then(({ data }) => {
        if (!active) return;
        createdUrl = URL.createObjectURL(data);
        setSrcUrl(createdUrl);
      })
      .catch(() => {
        // Non-blocking fallback: download button still remains available
      });

    return () => {
      active = false;
      if (createdUrl) {
        URL.revokeObjectURL(createdUrl);
      }
    };
  }, [fileUrl]);

  if (!srcUrl) return null;

  return (
    <img
      src={srcUrl}
      alt={alt}
      style={{
        width: '100%',
        maxHeight: 150,
        objectFit: 'cover',
        borderRadius: 8,
        marginBottom: 8,
      }}
    />
  );
}

export default function ChatPanel({
  messages,
  currentUserId,
  onSendMessage,
  onSendFile,
  onClose,
}) {
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [downloadingId, setDownloadingId] = useState('');
  const [downloadError, setDownloadError] = useState('');
  const bottomRef = useRef(null);
  const fileInputRef = useRef(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    const trimmed = text.trim();
    if (!trimmed || sending) return;
    setSending(true);
    const ok = await onSendMessage(trimmed);
    if (ok) {
      setText('');
    }
    setSending(false);
  };

  const handleFileChange = async (e) => {
    const file = e.target.files?.[0];
    if (!file || !onSendFile) return;
    setDownloadError('');
    setUploading(true);
    await onSendFile(file, text.trim());
    setText('');
    e.target.value = '';
    setUploading(false);
  };

  const handleDownload = async (msg) => {
    if (!msg.fileUrl || downloadingId) return;
    setDownloadError('');
    setDownloadingId(msg.id);
    try {
      const { data } = await meetingAPI.downloadFileByUrl(msg.fileUrl);
      const blobUrl = URL.createObjectURL(data);
      const link = document.createElement('a');
      link.href = blobUrl;
      link.download = msg.fileName || 'meetspace-file';
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(blobUrl);
    } catch {
      setDownloadError('Unable to download file. Ensure you are an authorized participant.');
    } finally {
      setDownloadingId('');
    }
  };

  return (
    <aside className="room-drawer">
      <div className="drawer-header">
        <h3>In-Call Chat &amp; Files</h3>
        <button
          type="button"
          onClick={onClose}
          style={{ color: '#94a3b8' }}
          aria-label="Close chat"
        >
          <X size={18} />
        </button>
      </div>

      <div className="drawer-body">
        {downloadError && (
          <div className="alert alert-error" style={{ marginBottom: 10 }}>
            <span>{downloadError}</span>
          </div>
        )}

        {messages.length === 0 ? (
          <div style={{ textAlign: 'center', color: '#94a3b8', fontSize: '0.88rem', marginTop: 32 }}>
            No messages yet. Say hello or share a file with everyone!
          </div>
        ) : (
          messages.map((msg) => {
            const isOwn = msg.senderId === currentUserId;
            const isImage = msg.fileType?.startsWith('image/');
            return (
              <div key={msg.id} className={`chat-message ${isOwn ? 'own' : ''}`}>
                <div className="chat-message-meta">
                  <strong>{isOwn ? 'You' : msg.senderName}</strong>
                  <span>
                    {new Date(msg.createdAt).toLocaleTimeString([], {
                      hour: '2-digit',
                      minute: '2-digit',
                    })}
                  </span>
                </div>
                {msg.text && (
                  <div style={{ fontSize: '0.9rem', wordBreak: 'break-word', color: '#f1f5f9' }}>
                    {msg.text}
                  </div>
                )}
                {msg.type === 'file' && msg.fileUrl && (
                  <div
                    style={{
                      marginTop: 8,
                      padding: 10,
                      borderRadius: 10,
                      background: 'rgba(11, 17, 32, 0.65)',
                      border: '1px solid rgba(148, 163, 184, 0.2)',
                    }}
                  >
                    {isImage && <AuthenticatedImage fileUrl={msg.fileUrl} alt={msg.fileName} />}
                    <button
                      type="button"
                      onClick={() => handleDownload(msg)}
                      disabled={downloadingId === msg.id}
                      style={{
                        width: '100%',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: 8,
                        fontSize: '0.82rem',
                        color: '#93c5fd',
                        textAlign: 'left',
                      }}
                    >
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, minWidth: 0 }}>
                        <FileText size={15} />
                        <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                          {msg.fileName}
                        </span>
                      </span>
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4, flexShrink: 0 }}>
                        {formatBytes(msg.fileSize)}
                        <Download size={14} />
                      </span>
                    </button>
                  </div>
                )}
              </div>
            );
          })
        )}
        <div ref={bottomRef} />
      </div>

      <form onSubmit={handleSubmit} className="chat-input-bar">
        <input
          ref={fileInputRef}
          type="file"
          style={{ display: 'none' }}
          onChange={handleFileChange}
        />
        <button
          type="button"
          className="btn btn-secondary btn-sm"
          onClick={() => fileInputRef.current?.click()}
          disabled={uploading}
          title="Share a file (images, PDF, docs, text, ZIP up to 15 MB)"
          aria-label="Share a file"
        >
          <Paperclip size={16} />
        </button>
        <input
          type="text"
          placeholder={uploading ? 'Uploading file...' : 'Send a message...'}
          value={text}
          onChange={(e) => setText(e.target.value)}
        />
        <button
          type="submit"
          className="btn btn-primary btn-sm"
          disabled={!text.trim() || sending || uploading}
          aria-label="Send message"
        >
          <Send size={16} />
        </button>
      </form>
    </aside>
  );
}
