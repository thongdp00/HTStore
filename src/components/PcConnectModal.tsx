import React, { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { Check, Copy, Laptop, Wifi, X } from 'lucide-react';

interface PcConnectModalProps {
  open: boolean;
  pcAdminUrl: string;
  lanIps: string[];
  port: number;
  onClose: () => void;
  onSwitchToPcView: () => void;
}

export const PcConnectModal: React.FC<PcConnectModalProps> = ({
  open,
  pcAdminUrl,
  lanIps,
  port,
  onClose,
  onSwitchToPcView,
}) => {
  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!open || !pcAdminUrl) return;
    QRCode.toDataURL(pcAdminUrl, {
      width: 220,
      margin: 2,
      color: {
        dark: '#060d24',
        light: '#ffffff',
      },
    })
      .then(setQrDataUrl)
      .catch((err) => console.error('QR generation failed:', err));
  }, [open, pcAdminUrl]);

  if (!open) return null;

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(pcAdminUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard might be restricted in some headless contexts
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="pc-connect-title"
    >
      <div className="w-full max-w-2xl rounded-2xl border border-cyan-400/40 bg-[#0b193d] p-6 shadow-2xl">
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-cyan-400/15 text-cyan-300 ring-1 ring-cyan-400/40">
              <Laptop className="h-5 w-5" aria-hidden="true" />
            </div>
            <div>
              <h2
                id="pc-connect-title"
                className="font-display text-xl font-bold text-white"
              >
                Cập nhật APK thông qua Máy tính
              </h2>
              <p className="text-xs text-slate-300">
                Truy cập trình quản lý từ máy tính cùng mạng hoặc chuyển trực tiếp trên trình duyệt này.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng hộp thoại kết nối PC"
            className="rounded-lg border border-white/10 bg-white/5 p-2 text-slate-300 hover:bg-white/10 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-6 grid grid-cols-1 gap-6 md:grid-cols-[200px_1fr] items-center">
          <div className="flex flex-col items-center justify-center rounded-xl bg-white p-3 shadow-inner">
            {qrDataUrl ? (
              <img
                src={qrDataUrl}
                alt="Mã QR mở trang cập nhật APK từ máy tính"
                className="h-44 w-44 object-contain"
              />
            ) : (
              <div className="flex h-44 w-44 items-center justify-center text-xs text-slate-500">
                Đang tạo mã QR...
              </div>
            )}
          </div>

          <div className="space-y-4">
            <div>
              <span className="text-xs font-semibold text-cyan-300">
                Bước 1 — Mở liên kết trên trình duyệt máy tính
              </span>
              <div className="mt-1.5 flex items-center gap-2">
                <input
                  type="text"
                  readOnly
                  value={pcAdminUrl}
                  aria-label="Đường dẫn trình quản lý PC"
                  className="w-full rounded-lg border border-white/15 bg-[#07112e] px-3 py-2 font-mono-tabular text-xs text-cyan-200 focus:outline-none"
                />
                <button
                  type="button"
                  onClick={handleCopy}
                  className="flex shrink-0 items-center gap-1.5 rounded-lg border border-white/15 bg-white/10 px-3 py-2 text-xs font-semibold text-white hover:bg-white/20"
                >
                  {copied ? (
                    <>
                      <Check className="h-3.5 w-3.5 text-emerald-400" />
                      <span>Đã chép</span>
                    </>
                  ) : (
                    <>
                      <Copy className="h-3.5 w-3.5" />
                      <span>Sao chép</span>
                    </>
                  )}
                </button>
              </div>
            </div>

            {lanIps.length > 0 && (
              <div className="rounded-xl border border-white/10 bg-[#07112e]/80 p-3 text-xs text-slate-300">
                <div className="flex items-center gap-1.5 font-semibold text-slate-200">
                  <Wifi className="h-3.5 w-3.5 text-emerald-400" aria-hidden="true" />
                  <span>Địa chỉ mạng LAN nội bộ:</span>
                </div>
                <div className="mt-1 flex flex-wrap gap-3 font-mono-tabular text-cyan-300">
                  {lanIps.map((ip) => (
                    <span key={ip}>
                      http://{ip}:{port}/?mode=pc
                    </span>
                  ))}
                </div>
              </div>
            )}

            <div className="space-y-1.5 text-xs text-slate-300">
              <p>
                <strong className="text-white">Bước 2:</strong> Chọn tệp{' '}
                <code className="font-mono-tabular text-cyan-300">.apk</code> từ máy tính để cập nhật phiên bản mới hoặc thêm ứng dụng mới.
              </p>
              <p>
                <strong className="text-white">Bước 3:</strong> Màn hình Android TV tự động đồng bộ ngay lập tức và sẵn sàng tải APK mới.
              </p>
            </div>
          </div>
        </div>

        <div className="mt-6 flex flex-col sm:flex-row justify-end gap-3 border-t border-white/10 pt-4">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl border border-white/15 px-4 py-2.5 text-xs font-semibold text-slate-200 hover:bg-white/10"
          >
            Tiếp tục xem trên TV
          </button>
          <button
            type="button"
            onClick={onSwitchToPcView}
            className="flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-cyan-300 to-teal-300 px-5 py-2.5 text-xs font-bold text-[#051629] hover:from-cyan-200 hover:to-teal-200"
          >
            <Laptop className="h-4 w-4" aria-hidden="true" />
            <span>Mở Trình Quản Lý Máy Tính Ngay</span>
          </button>
        </div>
      </div>
    </div>
  );
};
