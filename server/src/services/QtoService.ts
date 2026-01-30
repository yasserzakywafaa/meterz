import { Response } from "express";
import fs from "fs";
import os from "os";
import path from "path";
import { spawn } from "child_process";

export const processAndStreamDwgFile = async (
  file: any,
  res: Response,
): Promise<any> => {
  console.log("📦 Streaming QTO Demo...");

  if (!file) throw new Error("❌ No file uploaded");

  const tempDir = os.tmpdir();
  const tempFilePath = path.join(
    tempDir,
    `qto_${Date.now()}_${file.originalname}`,
  );
  await fs.promises.writeFile(tempFilePath, file.buffer);
  const pythonScriptPath = path.resolve(
    __dirname,
    "../../python/dwg_parser/dwg_parser.py",
  );

  // Setup SSE
  res.setHeader("Content-Type", "text/event-stream");
  res.setHeader("Cache-Control", "no-cache");
  res.setHeader("Connection", "keep-alive");
  res.flushHeaders();
  res.write(
    `data: ${JSON.stringify({ event: "log", message: "Starting QTO processing" })}\n\n`,
  );

  const py = spawn("python3", [pythonScriptPath, tempFilePath], {
    stdio: ["ignore", "pipe", "pipe"],
  });
  let collecting = false;
  let jsonPayload = "";
  let stdoutBuffer = "";

  py.stdout.on("data", (data: any) => {
    stdoutBuffer += data.toString();
    const lines = stdoutBuffer.split("\n");
    stdoutBuffer = lines.pop() || ""; // Keep the last incomplete line

    for (const line of lines) {
      const trimmedLine = line.trim();
      if (!trimmedLine) continue;

      if (trimmedLine.includes("QTO_JSON_START")) {
        collecting = true;
        continue; // Don't log the marker
      }

      if (trimmedLine.includes("QTO_JSON_END")) {
        collecting = false;
        processPayload(jsonPayload, res);
        continue; // Don't log the marker
      }

      if (collecting) {
        jsonPayload += line + "\n";
      } else {
        // Only send as log if not collecting JSON
        res.write(
          `data: ${JSON.stringify({ event: "log", message: trimmedLine })}\n\n`,
        );
      }
    }
  });

  py.stderr.on("data", (d: any) => {
    const errorText = d.toString().trim();
    if (errorText) {
      const lines = errorText.split("\n");
      for (const line of lines) {
        if (line.trim()) {
          res.write(
            `data: ${JSON.stringify({ event: "log", message: line.trim() })}\n\n`,
          );
        }
      }
    }
  });

  py.on("close", (code: number) => {
    if (code !== 0) {
      res.write(
        `data: ${JSON.stringify({ event: "error", message: "Python exited with code " + code })}\n\n`,
      );
      res.end();
    } else {
      // If successful, end is handled in processPayload or here if strictly necessary,
      // but usually processPayload should have fired.
      // We can send a final done message if needed, but the payload event serves as success.
      // res.end(); // Handled in processPayload
    }
  });
};

const processPayload = (jsonStr: string, res: Response) => {
  try {
    const payload = JSON.parse(jsonStr);

    // Build BOQ items from payload
    const boqItems: any[] = [];
    let itemCounter = 1;

    if (payload?.summary?.concrete?.volume_m3 > 0) {
      boqItems.push({
        item_no: `C-${itemCounter++}`,
        description: "Concrete Works (Walls, Slabs, Foundations)",
        quantity: payload.summary.concrete.volume_m3,
        unit: "m³",
        notes: `Total area: ${payload.summary.concrete.area_m2} m²`,
      });
    }

    if (payload?.summary?.steel?.weight_tonnes > 0) {
      boqItems.push({
        item_no: `S-${itemCounter++}`,
        description: "Reinforcement Steel Bars",
        quantity: payload.summary.steel.weight_tonnes,
        unit: "tonnes",
        notes: `Total length: ${payload.summary.steel.length_m} m`,
      });
    }

    const responseData = {
      success: true,
      qto: { summary: payload.summary },
      boq: { items: boqItems },
      metadata: payload.metadata,
    };

    res.write(
      `data: ${JSON.stringify({ event: "payload", payload: responseData })}\n\n`,
    );
    res.end();
  } catch (e) {
    console.error("Error parsing QTO JSON:", e);
    res.write(
      `data: ${JSON.stringify({ event: "error", message: "Failed to parse QTO JSON" })}\n\n`,
    );
    res.end();
  }
};

const QtoService = {
  // processDwgFile,
  processAndStreamDwgFile,
};

export default QtoService;
