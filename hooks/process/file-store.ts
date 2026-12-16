export interface FileStore {
  read(path: string): Promise<string | null>
  readFrom(path: string, byteOffset: number): Promise<string | null>
  append(path: string, text: string): Promise<void>
  write(path: string, text: string): Promise<void>
  size(path: string): Promise<number>
  list(dir: string): Promise<string[]>
  rename(from: string, to: string): Promise<void>
  remove(path: string): Promise<void>
  gzip(from: string, to: string): Promise<void>
  readGz(path: string): Promise<string | null>
}
