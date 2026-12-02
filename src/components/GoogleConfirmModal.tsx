import React, { useEffect, useState } from "react";
import { ShieldAlert, Check, X } from "lucide-react";
import { googleConfirmManager, GoogleWriteConfirmationRequest } from "../services/google/GoogleConfirmManager";
import { FOUNDRY_Z_LAYERS } from "../theme";

export const GoogleConfirmModal: React.FC = () => {
  const [req, setReq] = useState<GoogleWriteConfirmationRequest | null>(() =>
    googleConfirmManager.getCurrent()
  );

  useEffect(() => {
    return googleConfirmManager.subscribe(setReq);
  }, []);

  if (!req) return null;

  return (
    <div
      className="fixed inset-0 flex items-center justify-center bg-black/65 backdrop-blur-xs p-4"
      style={{ zIndex: FOUNDRY_Z_LAYERS.dialog + 40 }}
      role="dialog"
      aria-modal="true"
      aria-labelledby="google-confirm-title"
    >
      <div className="w-full max-w-md rounded-2xl border border-[#292C30] bg-[#131518] text-[#F5F5F5] shadow-2xl overflow-hidden">
        <div className="flex items-center gap-2.5 px-5 py-4 border-b border-[#292C30] bg-[#17191C]">
          <ShieldAlert size={18} className="text-[#BCE5F8] shrink-0" />
          <div className="min-w-0">
            <h3 id="google-confirm-title" className="text-sm font-semibold truncate">
              Confirm Google Workspace Action
            </h3>
            <p className="text-[11px] text-[#8B929C] truncate">{req.service}</p>
          </div>
        </div>

        <div className="p-5 space-y-3 text-xs">
          <p className="text-[#E2E8F0] leading-relaxed">
            <span className="font-semibold text-[#BCE5F8]">{req.actionLabel}:</span>{" "}
            <span className="font-medium text-white">{req.targetTitle}</span>
            {typeof req.affectedCount === "number" ? ` (${req.affectedCount} items)` : ""}
          </p>

          {req.details.length > 0 && (
            <ul className="rounded-xl bg-[#0D0F12] border border-[#292C30] p-3 space-y-1.5 text-[11px] text-[#A0AAB4] list-disc pl-6">
              {req.details.map((d, i) => (
                <li key={i}>{d}</li>
              ))}
            </ul>
          )}

          <p className="text-[11px] text-[#8B929C]">
            This will write to your connected Google account. Synthetic Fall 2026 demo records are excluded unless manually selected.
          </p>
        </div>

        <div className="flex items-center justify-end gap-2 px-5 py-3.5 border-t border-[#292C30] bg-[#101214]">
          <button
            type="button"
            onClick={() => googleConfirmManager.respond(req.id, false)}
            className="flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-medium bg-[#1E2228] hover:bg-[#292C30] text-[#D1D5DB] border border-[#292C30] cursor-pointer"
          >
            <X size={13} />
            Cancel
          </button>
          <button
            type="button"
            onClick={() => googleConfirmManager.respond(req.id, true)}
            className="flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-semibold bg-[#BCE5F8] text-[#0B0D0F] hover:opacity-90 cursor-pointer"
          >
            <Check size={13} />
            Confirm
          </button>
        </div>
      </div>
    </div>
  );
};
