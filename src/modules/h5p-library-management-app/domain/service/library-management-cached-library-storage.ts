import {
	cacheImplementations,
	IInstalledLibrary,
	ILibraryMetadata,
	ILibraryStorage,
	LibraryName,
} from '@lumieducation/h5p-server';
import { Cache } from 'cache-manager';

/**
 * CachedLibraryStorage of @lumieducation/h5p-server (at least up to 11.0.10) starts the database write in addLibrary
 * without awaiting it before invalidating the cache. This has two consequences:
 * - If the write fails while the cache is still being invalidated, its rejection is unhandled. Node then terminates
 *   the process instead of passing the error to the caller, which would log it and continue.
 * - A concurrent request, e.g. of the editor, can cache the old library list or installation status again. As these
 *   cache entries do not expire, the editor would keep using them.
 * This class awaits the write before invalidating the cache.
 */
export class LibraryManagementCachedLibraryStorage extends cacheImplementations.CachedLibraryStorage {
	constructor(
		storage: ILibraryStorage,
		private readonly cacheAdapter: Cache
	) {
		super(storage, cacheAdapter);
	}

	public override async addLibrary(libraryMetadata: ILibraryMetadata, restricted: boolean): Promise<IInstalledLibrary> {
		try {
			const installedLibrary = await this.storage.addLibrary(libraryMetadata, restricted);

			return installedLibrary;
		} finally {
			await this.invalidateCacheOfAddedLibrary(libraryMetadata);
		}
	}

	// Same cache keys as invalidated by CachedLibraryStorage.addLibrary, where they are private.
	private async invalidateCacheOfAddedLibrary(library: ILibraryMetadata): Promise<void> {
		const uberName = LibraryName.toUberName(library);

		await Promise.all([
			this.cacheAdapter.del('installed-library-names'),
			this.cacheAdapter.del(`installed-library-names-${library.machineName}`),
			this.cacheAdapter.del('addons'),
			this.cacheAdapter.del(`${uberName}-is-installed`),
			this.cacheAdapter.del(`${uberName}-files`),
		]);
	}
}
