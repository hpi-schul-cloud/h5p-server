import { createMock, DeepMocked } from '@golevelup/ts-jest';
import { cacheImplementations, IInstalledLibrary, ILibraryName, ILibraryStorage } from '@lumieducation/h5p-server';
import { createCache } from 'cache-manager';
import { installedLibraryFactory } from '../../../h5p-core/testing';
import { LibraryManagementCachedLibraryStorage } from './library-management-cached-library-storage';

describe('LibraryManagementCachedLibraryStorage', () => {
	const setup = () => {
		const storage = createMock<ILibraryStorage>();
		const cache = createCache();
		const cachedLibraryStorage = new LibraryManagementCachedLibraryStorage(storage, cache);
		const library = installedLibraryFactory.build({ machineName: 'H5P.Test', majorVersion: 1, minorVersion: 2 });

		return { storage, cache, cachedLibraryStorage, library };
	};

	// Keeps the next storage write pending until the returned function is called.
	const mockPendingWrite = (storage: DeepMocked<ILibraryStorage>) => {
		let completeWrite: (library: IInstalledLibrary) => void = () => undefined;
		storage.addLibrary.mockReturnValueOnce(
			new Promise<IInstalledLibrary>((resolve) => {
				completeWrite = resolve;
			})
		);

		return (library: IInstalledLibrary) => completeWrite(library);
	};

	const flushPromises = () => new Promise((resolve) => setImmediate(resolve));

	describe('addLibrary', () => {
		describe('when the library is added', () => {
			it('should add the library to the storage and return the installed library', async () => {
				const { storage, cachedLibraryStorage, library } = setup();
				storage.addLibrary.mockResolvedValueOnce(library);

				const result = await cachedLibraryStorage.addLibrary(library, false);

				expect(storage.addLibrary).toHaveBeenCalledWith(library, false);
				expect(result).toBe(library);
			});

			it('should invalidate the cache only after the write has completed', async () => {
				const { storage, cache, cachedLibraryStorage, library } = setup();
				const completeWrite = mockPendingWrite(storage);
				const delSpy = jest.spyOn(cache, 'del');

				const addLibraryPromise = cachedLibraryStorage.addLibrary(library, false);
				await flushPromises();

				expect(delSpy).not.toHaveBeenCalled();

				completeWrite(library);
				await addLibraryPromise;

				expect(delSpy).toHaveBeenCalledWith('installed-library-names');
				expect(delSpy).toHaveBeenCalledWith('installed-library-names-H5P.Test');
				expect(delSpy).toHaveBeenCalledWith('addons');
				expect(delSpy).toHaveBeenCalledWith('H5P.Test-1.2-is-installed');
				expect(delSpy).toHaveBeenCalledWith('H5P.Test-1.2-files');
			});

			// Detects changed cache keys after an update of @lumieducation/h5p-server.
			it('should invalidate the same cache keys as CachedLibraryStorage of @lumieducation/h5p-server', async () => {
				const { storage, cache, cachedLibraryStorage, library } = setup();
				storage.addLibrary.mockResolvedValue(library);
				const lumiCache = createCache();
				const lumiCachedLibraryStorage = new cacheImplementations.CachedLibraryStorage(storage, lumiCache);
				const delSpy = jest.spyOn(cache, 'del');
				const lumiDelSpy = jest.spyOn(lumiCache, 'del');

				await cachedLibraryStorage.addLibrary(library, false);
				await lumiCachedLibraryStorage.addLibrary(library, false);

				const invalidatedKeys = delSpy.mock.calls.map(([key]) => key).sort();
				const lumiInvalidatedKeys = lumiDelSpy.mock.calls.map(([key]) => key).sort();
				expect(invalidatedKeys).toEqual(lumiInvalidatedKeys);
			});
		});

		describe('when the library is read while it is being added', () => {
			it('should not keep the outdated library list and installation status in the cache', async () => {
				const { storage, cachedLibraryStorage, library } = setup();
				const libraryName: ILibraryName = {
					machineName: library.machineName,
					majorVersion: library.majorVersion,
					minorVersion: library.minorVersion,
				};
				const completeWrite = mockPendingWrite(storage);
				storage.getInstalledLibraryNames.mockResolvedValueOnce([]).mockResolvedValueOnce([libraryName]);
				storage.isInstalled.mockResolvedValueOnce(false).mockResolvedValueOnce(true);

				const addLibraryPromise = cachedLibraryStorage.addLibrary(library, false);
				await flushPromises();
				await cachedLibraryStorage.getInstalledLibraryNames();
				await cachedLibraryStorage.isInstalled(library);
				completeWrite(library);
				await addLibraryPromise;

				const installedLibraryNames = await cachedLibraryStorage.getInstalledLibraryNames();
				const isInstalled = await cachedLibraryStorage.isInstalled(library);

				expect(installedLibraryNames).toEqual([libraryName]);
				expect(isInstalled).toBe(true);
			});
		});

		describe('when the write fails', () => {
			it('should throw the error and still invalidate the cache', async () => {
				const { storage, cache, cachedLibraryStorage, library } = setup();
				const error = new Error('write failed');
				storage.addLibrary.mockRejectedValueOnce(error);
				// Like the MongoDB cache, the invalidation takes longer than the failing write. If the write was not awaited,
				// its rejection would be unhandled in the meantime, which terminates the process and fails this test.
				const delSpy = jest.spyOn(cache, 'del').mockImplementation(async () => {
					await flushPromises();

					return true;
				});

				await expect(cachedLibraryStorage.addLibrary(library, false)).rejects.toThrow(error);
				expect(delSpy).toHaveBeenCalledWith('installed-library-names');
			});
		});
	});
});
