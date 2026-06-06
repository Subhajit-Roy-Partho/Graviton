import axios, { AxiosInstance, AxiosError } from 'axios';

// Canvas API configuration
const CANVAS_BASE_URL = process.env.CANVAS_BASE_URL || '';
const CANVAS_API_TOKEN = process.env.CANVAS_API_TOKEN || '';
const CANVAS_COURSE_ID = process.env.CANVAS_COURSE_ID || '';
const SUBMISSION_FOLDER_BASE = process.env.CANVAS_SUBMISSION_FOLDER || 'Graviton_Submissions';
const ADMIN_FOLDER_BASE = process.env.CANVAS_ADMIN_FOLDER || 'Graviton_Admin';

export function isCanvasConfigured(): boolean {
  return Boolean(CANVAS_BASE_URL && CANVAS_API_TOKEN && CANVAS_COURSE_ID);
}

// Create axios instance for Canvas API
const canvasApi: AxiosInstance = axios.create({
  baseURL: `${CANVAS_BASE_URL}/api/v1`,
  headers: {
    'Authorization': `Bearer ${CANVAS_API_TOKEN}`,
    'Content-Type': 'application/json',
  },
  timeout: 30000, // 30 second timeout
});

// Error handling helper
function handleCanvasError(error: AxiosError, context: string): never {
  console.error(`[Canvas API] Error in ${context}:`, error.response?.data || error.message);
  throw new Error(`Canvas API Error (${context}): ${error.response?.statusText || error.message}`);
}

/**
 * Get or create the base Graviton_Submissions folder
 */
async function getOrCreateBaseFolder(): Promise<number> {
  try {
    // List all folders in the course
    const foldersResponse = await canvasApi.get(`/courses/${CANVAS_COURSE_ID}/folders`);
    const folders = foldersResponse.data;
    
    // Look for existing base folder
    const baseFolder = folders.find((f: any) => f.name === SUBMISSION_FOLDER_BASE);
    
    if (baseFolder) {
      console.log(`[Canvas] Found existing base folder: ${SUBMISSION_FOLDER_BASE} (ID: ${baseFolder.id})`);
      return baseFolder.id;
    }
    
    // Create base folder if it doesn't exist
    console.log(`[Canvas] Creating base folder: ${SUBMISSION_FOLDER_BASE}`);
    const createResponse = await canvasApi.post(`/courses/${CANVAS_COURSE_ID}/folders`, {
      name: SUBMISSION_FOLDER_BASE,
      locked: false,
      hidden: false, // Visible to instructors
    });
    
    return createResponse.data.id;
  } catch (error) {
    handleCanvasError(error as AxiosError, 'getOrCreateBaseFolder');
  }
}

async function getOrCreateRootFolder(rootFolderName: string): Promise<number> {
  try {
    const foldersResponse = await canvasApi.get(`/courses/${CANVAS_COURSE_ID}/folders`);
    const folders = foldersResponse.data;
    const existingFolder = folders.find((f: any) => f.name === rootFolderName);

    if (existingFolder) {
      return existingFolder.id;
    }

    const createResponse = await canvasApi.post(`/courses/${CANVAS_COURSE_ID}/folders`, {
      name: rootFolderName,
      locked: false,
      hidden: false,
    });

    return createResponse.data.id;
  } catch (error) {
    handleCanvasError(error as AxiosError, 'getOrCreateRootFolder');
  }
}

export async function getOrCreateCourseFolderPath(
  pathSegments: string[],
  rootFolderName: string = ADMIN_FOLDER_BASE
): Promise<{ folderId: number; folderPath: string }> {
  try {
    let currentFolderId = await getOrCreateRootFolder(rootFolderName);
    const normalizedSegments = pathSegments.map((segment) => segment.trim()).filter(Boolean);

    for (const segment of normalizedSegments) {
      const foldersResponse = await canvasApi.get(`/folders/${currentFolderId}/folders`);
      const existingFolder = foldersResponse.data.find((f: any) => f.name === segment);

      if (existingFolder) {
        currentFolderId = existingFolder.id;
        continue;
      }

      const createFolderResponse = await canvasApi.post(`/folders/${currentFolderId}/folders`, {
        name: segment,
        locked: false,
        hidden: false,
      });
      currentFolderId = createFolderResponse.data.id;
    }

    const folderPath = `/${[rootFolderName, ...normalizedSegments].join('/')}`;
    return { folderId: currentFolderId, folderPath };
  } catch (error) {
    handleCanvasError(error as AxiosError, 'getOrCreateCourseFolderPath');
  }
}

export async function uploadCourseFile(options: {
  folderSegments: string[];
  fileName: string;
  mimeType: string;
  content: ArrayBuffer | Uint8Array | Buffer | string;
  rootFolderName?: string;
}): Promise<{ fileId: number; folderId: number; url: string }> {
  const { folderSegments, fileName, mimeType, content, rootFolderName = ADMIN_FOLDER_BASE } = options;

  try {
    const { folderId } = await getOrCreateCourseFolderPath(folderSegments, rootFolderName);
    const encodedContent =
      typeof content === 'string'
        ? new TextEncoder().encode(content)
        : content instanceof ArrayBuffer
          ? new Uint8Array(content)
          : content;

    const uploadInitResponse = await canvasApi.post(`/courses/${CANVAS_COURSE_ID}/files`, {
      name: fileName,
      size: encodedContent.byteLength,
      content_type: mimeType,
      parent_folder_id: folderId,
      on_duplicate: 'rename',
    });

    const { upload_url, upload_params, id: fileId } = uploadInitResponse.data;
    const formData = new FormData();

    Object.entries(upload_params).forEach(([key, value]) => {
      formData.append(key, value as string);
    });

    const bytes = encodedContent instanceof Uint8Array ? encodedContent : new Uint8Array(encodedContent);
    const arrayBuffer = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
    const blob = new Blob([arrayBuffer], { type: mimeType });
    formData.append('file', blob, fileName);

    const uploadResponse = await axios.post(upload_url, formData, {
      headers: {
        'Content-Type': 'multipart/form-data',
      },
    });

    return {
      fileId: uploadResponse.data.id || fileId,
      folderId,
      url: uploadResponse.data.url || uploadResponse.data.location,
    };
  } catch (error) {
    handleCanvasError(error as AxiosError, 'uploadCourseFile');
  }
}

/**
 * Get or create a student-specific folder for a worksheet
 * Path: /Graviton_Submissions/{student_id}/{worksheet_id}
 */
export async function getOrCreateStudentFolder(
  studentId: string,
  worksheetId: string
): Promise<{ folderId: number; folderPath: string }> {
  try {
    const baseFolderId = await getOrCreateBaseFolder();
    
    // Create student folder under base
    const studentFolderName = `student_${studentId}`;
    let studentFolderId: number;
    
    // Check if student folder exists
    const studentFoldersResponse = await canvasApi.get(`/folders/${baseFolderId}/folders`);
    const existingStudentFolder = studentFoldersResponse.data.find(
      (f: any) => f.name === studentFolderName
    );
    
    if (existingStudentFolder) {
      studentFolderId = existingStudentFolder.id;
    } else {
      const createStudentFolderResponse = await canvasApi.post(`/folders/${baseFolderId}/folders`, {
        name: studentFolderName,
        locked: false,
        hidden: false,
      });
      studentFolderId = createStudentFolderResponse.data.id;
    }
    
    // Create worksheet folder under student folder
    const worksheetFolderName = `lab_${worksheetId}`;
    const worksheetFoldersResponse = await canvasApi.get(`/folders/${studentFolderId}/folders`);
    const existingWorksheetFolder = worksheetFoldersResponse.data.find(
      (f: any) => f.name === worksheetFolderName
    );
    
    let worksheetFolderId: number;
    if (existingWorksheetFolder) {
      worksheetFolderId = existingWorksheetFolder.id;
    } else {
      const createWorksheetFolderResponse = await canvasApi.post(
        `/folders/${studentFolderId}/folders`,
        {
          name: worksheetFolderName,
          locked: false,
          hidden: false,
        }
      );
      worksheetFolderId = createWorksheetFolderResponse.data.id;
    }
    
    const folderPath = `/${SUBMISSION_FOLDER_BASE}/${studentFolderName}/${worksheetFolderName}`;
    console.log(`[Canvas] Student folder ready: ${folderPath} (ID: ${worksheetFolderId})`);
    
    return { folderId: worksheetFolderId, folderPath };
  } catch (error) {
    handleCanvasError(error as AxiosError, 'getOrCreateStudentFolder');
  }
}

/**
 * Upload a student submission file to Canvas
 */
export async function uploadSubmissionFile(
  studentId: string,
  worksheetId: string,
  submissionData: any
): Promise<{ fileId: number; folderId: number; url: string }> {
  try {
    const { folderId } = await getOrCreateStudentFolder(studentId, worksheetId);
    
    // Create filename with timestamp
    const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
    const filename = `submission_${timestamp}.json`;
    
    // Step 1: Tell Canvas we want to upload a file
    const uploadParams = {
      name: filename,
      size: JSON.stringify(submissionData).length,
      content_type: 'application/json',
      parent_folder_id: folderId,
      on_duplicate: 'rename', // Rename if file exists
    };
    
    const uploadInitResponse = await canvasApi.post(
      `/courses/${CANVAS_COURSE_ID}/files`,
      uploadParams
    );
    
    const { upload_url, upload_params, id: fileId } = uploadInitResponse.data;
    
    // Step 2: Upload the actual file content
    const formData = new FormData();
    Object.entries(upload_params).forEach(([key, value]) => {
      formData.append(key, value as string);
    });
    
    // Convert JSON to Blob
    const blob = new Blob([JSON.stringify(submissionData, null, 2)], {
      type: 'application/json',
    });
    formData.append('file', blob, filename);
    
    const uploadResponse = await axios.post(upload_url, formData, {
      headers: {
        'Content-Type': 'multipart/form-data',
      },
    });
    
    console.log(`[Canvas] File uploaded successfully: ${filename} (ID: ${fileId})`);
    
    return {
      fileId: uploadResponse.data.id || fileId,
      folderId,
      url: uploadResponse.data.url || uploadResponse.data.location,
    };
  } catch (error) {
    handleCanvasError(error as AxiosError, 'uploadSubmissionFile');
  }
}

/**
 * Download a submission file from Canvas
 */
export async function downloadSubmissionFile(fileId: number): Promise<any> {
  try {
    const fileResponse = await canvasApi.get(`/files/${fileId}`);
    const fileUrl = fileResponse.data.url;
    
    // Download the actual file content
    const contentResponse = await axios.get(fileUrl);
    
    return contentResponse.data;
  } catch (error) {
    handleCanvasError(error as AxiosError, 'downloadSubmissionFile');
  }
}

/**
 * List all submission files for a student's worksheet
 */
export async function listStudentSubmissions(
  studentId: string,
  worksheetId: string
): Promise<any[]> {
  try {
    const { folderId } = await getOrCreateStudentFolder(studentId, worksheetId);
    
    const filesResponse = await canvasApi.get(`/folders/${folderId}/files`);
    
    return filesResponse.data;
  } catch (error) {
    handleCanvasError(error as AxiosError, 'listStudentSubmissions');
  }
}

/**
 * Get Canvas user information
 */
export async function getCanvasUser(canvasUserId: string): Promise<any> {
  try {
    const userResponse = await canvasApi.get(`/users/${canvasUserId}`);
    return userResponse.data;
  } catch (error) {
    handleCanvasError(error as AxiosError, 'getCanvasUser');
  }
}

/**
 * Get enrollments for the course (to fetch students, TAs, professors)
 */
export async function getCourseEnrollments(): Promise<any[]> {
  try {
    const enrollmentsResponse = await canvasApi.get(
      `/courses/${CANVAS_COURSE_ID}/enrollments`,
      {
        params: {
          per_page: 100,
        },
      }
    );
    
    return enrollmentsResponse.data;
  } catch (error) {
    handleCanvasError(error as AxiosError, 'getCourseEnrollments');
  }
}

export default canvasApi;
