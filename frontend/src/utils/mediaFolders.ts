/** Folder ids of the media library: "7" is proposal 7 (a partner project), "f3"
 *  fundraising project 3 (a donation appeal). Database ids, not the project
 *  numbers staff see (P7): those come from the server, see utils/projectCodes. */
import type { FolderId, MediaAsset, ProjectFolder } from './mediaLibraryApi'

/** A folder's id; falls back to the proposal id for servers that predate folder_id. */
export const folderIdOf = (folder: ProjectFolder): FolderId | null =>
  folder.folder_id !== undefined ? folder.folder_id
    : folder.project_id === null ? null : String(folder.project_id)

/** The folder an asset lives in, the same way. */
export const assetFolderId = (asset: MediaAsset): FolderId | null =>
  asset.folder_id !== undefined ? asset.folder_id
    : asset.project_id === null ? null : String(asset.project_id)
