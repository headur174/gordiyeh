import express from "express";
import { CommerceDB } from "../db";
import { requirePermission } from "../security/adminAuth";
import {
  ADAPTIVE_EXPERIENCE_STORAGE_KEY,
  DEFAULT_ADAPTIVE_EXPERIENCE_CONFIG,
  getActiveAdaptivePlaylist,
  normalizeAdaptiveExperienceConfig,
  validateAdaptiveExperienceConfig,
} from "../../src/utils/adaptiveExperience";

export const adaptiveExperienceRouter = express.Router();

function readConfig() {
  return normalizeAdaptiveExperienceConfig(
    CommerceDB.getKvJson(ADAPTIVE_EXPERIENCE_STORAGE_KEY, DEFAULT_ADAPTIVE_EXPERIENCE_CONFIG)
  );
}

// Public clients receive only enabled items whose schedule window is currently active.
adaptiveExperienceRouter.get("/adaptive-experience", (_req, res) => {
  try {
    const config = readConfig();
    res.setHeader("Cache-Control", "no-store, max-age=0");
    return res.json({
      success: true,
      config: { ...config, display: { ...config.display, playlist: getActiveAdaptivePlaylist(config) } },
      serverTime: new Date().toISOString(),
    });
  } catch {
    return res.status(500).json({ error: "Failed to read adaptive experience configuration." });
  }
});

adaptiveExperienceRouter.get("/admin/adaptive-experience", requirePermission("settings.system", "VIEW"), (_req, res) => {
  try {
    res.setHeader("Cache-Control", "no-store");
    return res.json({ success: true, config: readConfig() });
  } catch {
    return res.status(500).json({ error: "دریافت تنظیمات تجربه تطبیقی ناموفق بود." });
  }
});

adaptiveExperienceRouter.put("/admin/adaptive-experience", requirePermission("settings.system", "EDIT"), (req, res) => {
  try {
    if (!req.body || typeof req.body !== "object" || Array.isArray(req.body)) {
      return res.status(400).json({ error: "ساختار تنظیمات تجربه تطبیقی نامعتبر است." });
    }
    const config = normalizeAdaptiveExperienceConfig(req.body);
    const validationError = validateAdaptiveExperienceConfig(config);
    if (validationError) return res.status(400).json({ error: validationError });
    CommerceDB.setKvJson(ADAPTIVE_EXPERIENCE_STORAGE_KEY, config);
    return res.json({ success: true, config });
  } catch {
    return res.status(500).json({ error: "ذخیره تنظیمات تجربه تطبیقی ناموفق بود." });
  }
});
