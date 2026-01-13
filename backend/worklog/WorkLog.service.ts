import { POWorkLog, POWorkLog_Attachments } from '../models';
import { FileDTO, PreviousWorkLogDTO } from './WorkLog.dto';
import { UploadedFile } from 'express-fileupload';
import * as fs from 'fs/promises';
import * as path from 'path';
import { v4 as uuidv4 } from 'uuid';
import { EmailService } from '../services/email.service';
import { config } from 'dotenv';
import { getDataSource } from '../db';
import { DataSource } from 'typeorm';
config();

const emailService = new EmailService();

export class WorkLogService {
    private dataSource: DataSource;

    constructor() {
        this.initializeDataSource();
    }

    async initializeDataSource(): Promise<void> {
        this.dataSource = await getDataSource();
    }

    async getPreviousWorkLogEntries(acesId: string): Promise<PreviousWorkLogDTO[]> {
        try {
            if (!this.dataSource || !this.dataSource.isInitialized) {
                await this.initializeDataSource();
            }

            const workLogs = await this.dataSource.getRepository(POWorkLog).find({
                where: { ACES_ID: acesId },
                relations: ['attachments'],
                order: { Created_date: 'DESC' }
            });

            return workLogs.map(workLog => ({
                id: workLog.ID,
                created_date: workLog.Created_date.toISOString(),
                body: workLog.Body,
                mailto: workLog.Mailto,
                cc: workLog.Cc,
                bcc: workLog.Bcc,
                loggedby: workLog.Loggedby,
                attachments: workLog.attachments.map(attachment => ({
                    id: attachment.ID,
                    fileName: attachment.FileName,
                    filePath: attachment.FilePath,
                    poworklogid: attachment.Poworklogid
                }))
            }));
        } catch (error) {
            console.error('Error fetching previous work log entries:', error);
            throw new Error(`Failed to fetch previous work log entries: ${error}`);
        }
    }

    async saveFile(file: UploadedFile, acesID_WorkLog: string, attachmentPath: string): Promise<FileDTO> {
        try {
            const strFileName = file.name;
            const strFileExtn = path.extname(strFileName).toUpperCase();
            const strFileNamewithoutExtn = path.parse(strFileName).name;
            const tempDirectoryName = acesID_WorkLog;
            const atchdir = path.join(attachmentPath, tempDirectoryName);

            await fs.mkdir(atchdir, { recursive: true });

            let finalFileName = strFileName;
            let counter = 1;
            while (await this.fileExists(path.join(atchdir, finalFileName))) {
                finalFileName = `${strFileNamewithoutExtn}_${counter}${strFileExtn}`;
                counter++;
            }

            const finalFilePath = path.join(atchdir, finalFileName);
            await file.mv(finalFilePath);

            const fileDTO: FileDTO = {
                fileName: finalFileName,
                filePath: finalFilePath
            };

            return fileDTO;
        } catch (error: any) {
            console.error('Error saving file:', error);
            throw new Error(`Failed to save file: ${error.message}`);
        }
    }

    private async fileExists(filePath: string): Promise<boolean> {
        try {
            await fs.access(filePath);
            return true;
        } catch (error: any) {
            return false;
        }
    }

    async deleteFile(filePath: string): Promise<void> {
        try {
            await fs.unlink(filePath);
        } catch (error: any) {
            console.error('Error deleting file:', error);
            throw new Error(`Failed to delete file: ${error.message}`);
        }
    }

    async getFileData(filePath: string): Promise<Buffer> {
        try {
            return await fs.readFile(filePath);
        } catch (error: any) {
            console.error('Error reading file:', error);
            throw new Error(`Failed to read file: ${error.message}`);
        }
    }

    async sendEmailAndSaveWorkLog(
        from: string,
        to: string,
        cc: string | undefined,
        bcc: string | undefined,
        subject: string,
        body: string,
        files: FileDTO[],
        acesId: string,
        userId: string
    ): Promise<{ success: boolean; error?: string }> {
        let queryRunner = this.dataSource.createQueryRunner();

        try {
            queryRunner = this.dataSource.createQueryRunner();
            await queryRunner.connect();
            await queryRunner.startTransaction();

            const toCollection = to.split(';');
            const ccCollection = cc ? cc.split(';') : [];
            const bccCollection = bcc ? bcc.split(';') : [];

            const attachmentPaths = files.map(file => file.filePath);

            const emailResult = await emailService.sendEmail(
                from,
                toCollection,
                ccCollection,
                bccCollection,
                attachmentPaths,
                subject,
                body
            );

            if (!emailResult.success) {
                throw new Error(`Failed to send email: ${emailResult.error}`);
            }

            const workLog = new POWorkLog();
            workLog.ACES_ID = acesId;
            workLog.Mailfrom = from;
            workLog.Mailto = to;
            workLog.Cc = cc || '';
            workLog.Bcc = bcc || '';
            workLog.Subject = subject;
            workLog.Body = body;
            workLog.Isattached = files.length > 0;
            workLog.Created_by = userId;
            workLog.Created_date = new Date();
            workLog.Loggedby = from;

            const savedWorkLog = await queryRunner.manager.save(workLog);

            for (const file of files) {
                const attachment = new POWorkLog_Attachments();
                attachment.Poworklogid = savedWorkLog.ID;
                attachment.FileName = file.fileName;
                attachment.FilePath = file.filePath;
                await queryRunner.manager.save(attachment);
            }

            await queryRunner.commitTransaction();
            return { success: true };
        } catch (error: any) {
            console.error('Error sending email and saving work log:', error);
            if (queryRunner.isTransactionActive) {
                await queryRunner.rollbackTransaction();
            }
            return { success: false, error: error.message };
        } finally {
            await queryRunner.release();
        }
    }
}