export interface WorkLogDTO {
    id?: number;
    acesId: string;
    mailFrom: string;
    mailTo: string;
    cc?: string;
    bcc?: string;
    subject: string;
    body: string;
    isAttached: boolean;
    createdBy: string;
    createdDate?: Date;
}

export interface FileDTO {
    fileName: string;
    filePath: string;
}

export interface PreviousWorkLogDTO {
    id: number;
    created_date: string;
    body: string;
    mailto: string;
    cc: string;
    bcc: string;
    loggedby: string;
    attachments: {
        id: number;
        fileName: string;
        filePath: string;
        poworklogid: number;
    }[];
}