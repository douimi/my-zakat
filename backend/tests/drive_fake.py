"""An in-memory Google Drive for tests: folders, files and resumable sessions.

Answers like the v3 API does for the calls the site makes: a resumable session
acknowledges a contiguous prefix and creates the file when the last byte
arrives, ignores a chunk that does not start where it stands, and can be told
to fail once (`fail_next`) or to drop a session (`sessions[uri]["gone"]`).
"""
import hashlib
import itertools

import drive_client
from drive_client import ChunkResult, DriveError, DriveSessionGone


class FakeDrive:
    def __init__(self):
        self.files = {}
        self.sessions = {}
        self.ids = itertools.count(1)
        self.fail_next = 0          # transient errors to raise on the next chunk calls
        self.chunk_calls = 0
        self.updates = []           # file ids passed to update_file, in order
        self.fail_update_ids = set()  # update_file raises for these ids

    def _new_id(self, prefix):
        return "%s%d" % (prefix, next(self.ids))

    def _public(self, f):
        out = {k: v for k, v in f.items() if k != "data"}
        if f.get("data") is not None:
            out["size"] = str(len(f["data"]))
            out["md5Checksum"] = hashlib.md5(bytes(f["data"])).hexdigest()
        return out

    def create_folder(self, name, parent_id, app_properties=None):
        fid = self._new_id("folder")
        self.files[fid] = {"id": fid, "name": name, "mimeType": drive_client.FOLDER_MIME,
                           "parents": [parent_id], "appProperties": app_properties or {},
                           "trashed": False, "data": None}
        return self._public(self.files[fid])

    def get_file(self, file_id):
        if file_id not in self.files:
            raise DriveError("not found", status=404)
        return self._public(self.files[file_id])

    def update_file(self, file_id, *, name=None, add_parent=None, remove_parents=None, trashed=None):
        self.updates.append(file_id)
        if file_id in self.fail_update_ids:
            raise DriveError("backend error", status=503)
        if file_id not in self.files:
            raise DriveError("not found", status=404)
        f = self.files[file_id]
        if name is not None:
            f["name"] = name
        if add_parent:
            kept = [p for p in f["parents"] if p not in (remove_parents or []) and p != add_parent]
            if len(kept) >= 1:
                raise DriveError("a Shared Drive item cannot have two parents", status=403)
            f["parents"] = kept + [add_parent]
        if trashed is not None:
            f["trashed"] = trashed
        return self._public(f)

    def rename(self, file_id, name):
        return self.update_file(file_id, name=name)

    def move(self, file_id, new_parent_id, *, name=None):
        current = self.get_file(file_id)["parents"]
        if current == [new_parent_id]:
            return self.update_file(file_id, name=name) if name is not None else self.get_file(file_id)
        return self.update_file(file_id, name=name, add_parent=new_parent_id,
                                remove_parents=[p for p in current if p != new_parent_id])

    def find_folder(self, name, parent_id):
        for f in self.files.values():
            if (f["name"] == name and parent_id in f["parents"] and not f["trashed"]
                    and f["mimeType"] == drive_client.FOLDER_MIME):
                return self._public(f)
        return None

    def trash(self, file_id):
        return self.update_file(file_id, trashed=True)

    def start_resumable_upload(self, *, name, parent_id, content_type, size, app_properties=None):
        uri = "https://upload.example/session/%d" % next(self.ids)
        self.sessions[uri] = {"name": name, "parent": parent_id, "mime": content_type,
                              "size": size, "app": app_properties or {},
                              "data": bytearray(), "gone": False, "file_id": None}
        return uri

    def _state(self, s):
        if s["file_id"]:
            return ChunkResult(received=s["size"], complete=True,
                               file=self._public(self.files[s["file_id"]]))
        return ChunkResult(received=len(s["data"]))

    def upload_chunk(self, uri, data, start, total):
        self.chunk_calls += 1
        if self.fail_next:
            self.fail_next -= 1
            raise DriveError("backend error", status=503)
        s = self.sessions[uri]
        if s["gone"]:
            raise DriveSessionGone("gone", status=404)
        if start != len(s["data"]) or s["file_id"]:
            return self._state(s)          # Drive ignores a misplaced chunk
        s["data"].extend(data)
        if len(s["data"]) == s["size"]:
            fid = self._new_id("file")
            self.files[fid] = {"id": fid, "name": s["name"], "mimeType": s["mime"],
                               "parents": [s["parent"]], "appProperties": s["app"],
                               "trashed": False, "data": bytes(s["data"])}
            s["file_id"] = fid
        return self._state(s)

    def upload_status(self, uri, total):
        s = self.sessions[uri]
        if s["gone"]:
            raise DriveSessionGone("gone", status=404)
        return self._state(s)

    def upload_bytes(self, *, name, parent_id, content_type, data, app_properties=None,
                     chunk_bytes=8 * 1024 * 1024):
        uri = self.start_resumable_upload(name=name, parent_id=parent_id,
                                          content_type=content_type, size=len(data),
                                          app_properties=app_properties)
        return self.upload_chunk(uri, data, 0, len(data)).file

    def iter_content(self, file_id, chunk_bytes=1024 * 1024):
        data = self.files[file_id]["data"]
        for i in range(0, len(data), chunk_bytes):
            yield data[i:i + chunk_bytes]

    def download(self, file_id):
        return bytes(self.files[file_id]["data"])

    def in_folder(self, folder_id):
        return [f for f in self.files.values() if folder_id in f["parents"]]
