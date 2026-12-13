const express = require("express");
const multer = require("multer");
const crypto = require("crypto");
const axios = require("axios");
const FormData = require("form-data");

const app = express();

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 15 * 1024 * 1024 }
});

const PORT = process.env.PORT || 3000;

// سرویس اول: AudD
async function identifyAudD(buffer) {
  if (!process.env.AUDD_TOKEN) return null;

  const form = new FormData();

  form.append("api_token", process.env.AUDD_TOKEN);
  form.append("file", buffer, {
    filename: "music.webm",
    contentType: "application/octet-stream"
  });

  const response = await axios.post(
    "https://api.audd.io/",
    form,
    { headers: form.getHeaders(), timeout: 30000 }
  );

  const result = response.data.result;

  if (!result) return null;

  return {
    service: "AudD",
    title: result.title || "",
    artist: result.artist || "",
    album: result.album || "",
    release_date: result.release_date || "",
    song_link: result.song_link || ""
  };
}

// سرویس دوم: ACRCloud
async function identifyACR(buffer) {
  const host = process.env.ACR_HOST;
  const accessKey = process.env.ACR_ACCESS_KEY;
  const accessSecret = process.env.ACR_ACCESS_SECRET;

  if (!host || !accessKey || !accessSecret) return null;

  const timestamp = Math.floor(Date.now() / 1000).toString();

  const stringToSign = [
    "POST",
    "/v1/identify",
    accessKey,
    "audio",
    "1",
    timestamp
  ].join("\n");

  const signature = crypto
    .createHmac("sha1", accessSecret)
    .update(stringToSign)
    .digest("base64");

  const form = new FormData();

  form.append("sample", buffer, {
    filename: "music.webm",
    contentType: "application/octet-stream"
  });

  form.append("sample_bytes", buffer.length);
  form.append("access_key", accessKey);
  form.append("data_type", "audio");
  form.append("signature_version", "1");
  form.append("signature", signature);
  form.append("timestamp", timestamp);

  const response = await axios.post(
    `https://${host}/v1/identify`,
    form,
    {
      headers: form.getHeaders(),
      timeout: 30000
    }
  );

  const music = response.data?.metadata?.music?.[0];

  if (!music) return null;

  return {
    service: "ACRCloud",
    title: music.title || "",
    artist: music.artists?.map(a => a.name).join(", ") || "",
    album: music.album?.name || "",
    release_date: music.release_date || "",
    song_link: music.external_ids?.spotify
      ? "https://open.spotify.com/track/" +
        music.external_ids.spotify
      : ""
  };
}

// بررسی وضعیت سرور
app.get("/", (req, res) => {
  res.json({
    app: "GSM Tamana Fin-Music",
    status: "online",
    services: ["AudD", "ACRCloud"]
  });
});

// شناسایی آهنگ
app.post("/identify", upload.single("audio"), async (req, res) => {
  if (!req.file) {
    return res.status(400).json({
      error: "فایل صوتی ارسال نشده است."
    });
  }

  try {
    let result = null;

    // ابتدا AudD
    try {
      result = await identifyAudD(req.file.buffer);
    } catch (error) {
      console.error("AudD error:", error.message);
    }

    // در صورت پیدا نشدن آهنگ، ACRCloud
    if (!result) {
      try {
        result = await identifyACR(req.file.buffer);
      } catch (error) {
        console.error("ACRCloud error:", error.message);
      }
    }

    if (!result) {
      return res.status(404).json({
        error: "آهنگ شناسایی نشد یا سرویس‌ها تنظیم نشده‌اند."
      });
    }

    res.json(result);

  } catch (error) {
    console.error(error);

    res.status(500).json({
      error: "خطا در شناسایی آهنگ."
    });
  }
});

// خطای حجم فایل
app.use((error, req, res, next) => {
  if (error instanceof multer.MulterError) {
    return res.status(413).json({
      error: "حجم فایل بیشتر از ۱۵ مگابایت است."
    });
  }

  res.status(500).json({
    error: "خطای داخلی سرور."
  });
});

app.listen(PORT, "0.0.0.0", () => {
  console.log(
    `GSM Tamana Fin-Music server running on port ${PORT}`
  );
});
