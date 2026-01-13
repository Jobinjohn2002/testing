import { Request, Response } from 'express';
import { WorkLogService } from './WorkLog.service';
import { WorkLogDTO, FileDTO } from './WorkLog.dto';
import { UploadedFile } from 'express-fileupload';
import { verifyToken } from '../middleware/auth';
import { validateEmailList } from '../utils/validation';
import { config } from 'dotenv';
config();

const ATTACHMENT_PATH = process.env.ATTACHMENT_PATH || 'WorkLogAttachments';

export class WorkLogController {
    private workLogService: WorkLogService;

    constructor(workLogService: WorkLogService) {
        this.workLogService = workLogService;
    }

    async initializeWorkLog(req: Request, res: Response): Promise<void> {
        try {
            const acesID_Item = req.query.AcesID_Item as string;
            if (!acesID_Item) {
                res.status(400).json({ message: 'AcesID_Item is required' });
                return;
            }

            const acesID_ItemArray = acesID_Item.split('@');
            const acesId = acesID_ItemArray[0];

            const previousWorkLogs = await this.workLogService.getPreviousWorkLogEntries(acesId);
            res.status(200).json(previousWorkLogs);
        } catch (error: any) {
            console.error(error);
            res.status(500).json({ message: 'Failed to initialize work log', error: error.message });
        }
    }

    async uploadFile(req: Request, res: Response): Promise<void> {
        try {
            if (!req.files || Object.keys(req.files).length === 0) {
                res.status(400).json({ message: 'No files were uploaded.' });
                return;
            }

            const myImportFile = req.files.myImportFile as UploadedFile;
            const acesID_WorkLog = req.body.AcesID_WorkLog as string;

            if (!acesID_WorkLog) {
                res.status(400).json({ message: 'AcesID_WorkLog is required' });
                return;
            }

            const fileInfo: FileDTO = await this.workLogService.saveFile(myImportFile, acesID_WorkLog, ATTACHMENT_PATH);

            res.status(200).json(fileInfo);
        } catch (error: any) {
            console.error(error);
            res.status(500).json({ message: 'Failed to upload file', error: error.message });
        }
    }

    async deleteFile(req: Request, res: Response): Promise<void> {
        try {
            const filePath = req.query.filePath as string;

            if (!filePath) {
                res.status(400).json({ message: 'File path is required' });
                return;
            }

            await this.workLogService.deleteFile(filePath);
            res.status(204).send();
        } catch (error: any) {
            console.error(error);
            res.status(500).json({ message: 'Failed to delete file', error: error.message });
        }
    }

    async downloadFile(req: Request, res: Response): Promise<void> {
        try {
            const filePath = req.query.filePath as string;
            const fileName = req.query.fileName as string;

            if (!filePath || !fileName) {
                res.status(400).json({ message: 'File path and name are required' });
                return;
            }

            const fileData = await this.workLogService.getFileData(filePath);

            res.setHeader('Content-Type', `application/${filePath.split('.').pop()}`);
            res.setHeader('Content-Disposition', `attachment; filename="${encodeURIComponent(fileName.replace(/ /g, '_'))}"`);
            res.setHeader('Content-Length', fileData.length.toString());
            res.status(200).send(fileData);

        } catch (error: any) {
            console.error(error);
            res.status(500).json({ message: 'Failed to download file', error: error.message });
        }
    }

    async sendWorkLog(req: Request, res: Response): Promise<void> {
        try {
            const { to, cc, bcc, subject, body, acesId } = req.body;
            const files: FileDTO[] = req.body.files;
            const userId = req.user?.userId;
            const email = req.user?.email;

            if (!to || !subject || !body || !acesId) {
                res.status(400).json({ message: 'To, subject, body, and acesId are required' });
                return;
            }

            if (!validateEmailList(to) || (cc && !validateEmailList(cc)) || (bcc && !validateEmailList(bcc))) {
                res.status(400).json({ message: 'Invalid email format in To, CC, or BCC fields' });
                return;
            }

            const result = await this.workLogService.sendEmailAndSaveWorkLog(
                email,
                to,
                cc,
                bcc,
                subject,
                body,
                files,
                acesId,
                userId
            );

            if (result.success) {
                res.status(200).json({ message: 'Email sent and work log saved successfully' });
            } else {
                res.status(500).json({ message: 'Failed to send email or save work log', error: result.error });
            }
        } catch (error: any) {
            console.error(error);
            res.status(500).json({ message: 'Failed to send work log', error: error.message });
        }
    }
}

import express from 'express';
import { WorkLogController } from './WorkLog.controller';
import { WorkLogService } from './WorkLog.service';
import { verifyToken } from '../middleware/auth';
import multer from 'multer';

const router = express.Router();
const workLogService = new WorkLogService();
const workLogController = new WorkLogController(workLogService);

const upload = multer({ dest: 'uploads/' });

router.get('/init', verifyToken, (req, res) => workLogController.initializeWorkLog(req, res));
router.post('/upload', verifyToken, upload.single('myImportFile'), (req, res) => workLogController.uploadFile(req, res));
router.delete('/file', verifyToken, (req, res) => workLogController.deleteFile(req, res));
router.get('/download', verifyToken, (req, res) => workLogController.downloadFile(req, res));
router.post('/send', verifyToken, (req, res) => workLogController.sendWorkLog(req, res));

export default router;