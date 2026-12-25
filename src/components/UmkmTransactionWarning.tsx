import React from 'react';
import { AlertTriangle } from 'lucide-react';

interface UmkmTransactionWarningProps {
  className?: string;
}

export const UmkmTransactionWarning: React.FC<UmkmTransactionWarningProps> = ({
  className = '',
}) => (
  <div
    role="note"
    className={`bg-amber-50 border border-amber-200 text-amber-900 text-xs rounded-lg p-3 flex items-start gap-2 leading-relaxed ${className}`}
  >
    <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" aria-hidden="true" />
    <p>
      <strong>Peringatan:</strong> Portal UMKM Kelurahan Mangga hanya sebagai media informasi dan
      promosi. Seluruh proses transaksi sepenuhnya merupakan tanggung jawab Pembeli dan Penjual.
      Setiap bentuk penipuan atau pelanggaran dalam transaksi dapat diproses hukum dan dikenakan
      sanksi pidana sesuai peraturan perundang-undangan yang berlaku.
    </p>
  </div>
);
