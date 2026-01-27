import { exec } from "child_process";
import fs from "fs";
import os from "os";
import path from "path";

const processDwgFile = async (file: Express.Multer.File): Promise<any> => {
  if (!file) {
    throw new Error("❌ No file uploaded");
  }

  // Create a temporary file
  const tempDir = os.tmpdir();
  const tempFilePath = path.join(
    tempDir,
    `qto_${Date.now()}_${file.originalname}`,
  );

  // Write buffer to temp file
  await fs.promises.writeFile(tempFilePath, file.buffer);
  console.log(`✅ File saved to temp: ${tempFilePath}`);

  // Path to python script
  // Adjust path based on project structure: server/src/services -> server/python/dwg-parser
  const pythonScriptPath = path.resolve(
    __dirname,
    "../../python/dwg-parser/dwg_parser.py",
  );

  console.log(`⌛︎ Running Python script: ${pythonScriptPath}`);

  return new Promise((resolve, reject) => {
    exec(
      `python3 "${pythonScriptPath}" "${tempFilePath}"`,
      async (error, stdout, stderr) => {
        if (error) {
          console.error(`❌ Python execution error: ${error.message}`);
          console.error(`Stderr: ${stderr}`);

          // Cleanup input file
          try {
            await fs.promises.unlink(tempFilePath);
          } catch (e) {
            /* ignore */
          }

          reject(new Error(`Failed to process file: ${error.message}`));
          return;
        }

        console.log(`✅ Python script completed`);

        // The python script generates a file ending with _qto.json in the same directory as input
        const resultFilePath = path.join(
          path.dirname(tempFilePath),
          path.basename(tempFilePath, path.extname(tempFilePath)) + "_qto.json",
        );

        try {
          if (fs.existsSync(resultFilePath)) {
            const resultData = await fs.promises.readFile(
              resultFilePath,
              "utf-8",
            );
            const qtoReport = JSON.parse(resultData);

            // Transform to expected client format
            // Client expects: { success: boolean, qto: { summary: ... }, boq: { items: ... } }

            // Generate BOQ items from report
            const boqItems: any[] = [];
            let itemCounter = 1;

            // Concrete items
            if (qtoReport.summary.concrete.volume_m3 > 0) {
              boqItems.push({
                item_no: `C-${itemCounter++}`,
                description: "Concrete Works (Walls, Slabs, Foundations)",
                quantity: qtoReport.summary.concrete.volume_m3,
                unit: "m³",
                notes: `Total area: ${qtoReport.summary.concrete.area_m2} m²`,
              });
            }

            // Steel items
            if (qtoReport.summary.steel.weight_tonnes > 0) {
              boqItems.push({
                item_no: `S-${itemCounter++}`,
                description: "Reinforcement Steel Bars",
                quantity: qtoReport.summary.steel.weight_tonnes,
                unit: "tonnes",
                notes: `Total length: ${qtoReport.summary.steel.length_m} m`,
              });
            }

            const responseData = {
              success: true,
              qto: {
                summary: qtoReport.summary,
              },
              boq: {
                items: boqItems,
              },
              metadata: qtoReport.metadata,
            };

            // Cleanup result file
            await fs.promises.unlink(resultFilePath);

            resolve(responseData);
          } else {
            console.error("❌ Result file not found");
            reject(new Error("Result processing failed: Output file missing"));
          }
        } catch (err) {
          console.error("❌ Error reading result:", err);
          reject(new Error(`Failed to read results: ${(err as any).message}`));
        } finally {
          // Cleanup input file
          try {
            await fs.promises.unlink(tempFilePath);
          } catch (e) {
            /* ignore */
          }
        }
      },
    );
  });
};

const QtoService = {
  processDwgFile,
};

export default QtoService;
