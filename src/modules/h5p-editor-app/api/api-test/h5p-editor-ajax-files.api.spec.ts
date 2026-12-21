import { createMock, DeepMocked } from '@golevelup/ts-jest';
import { AuthorizationClientAdapter } from '@infra/authorization-client';
import { MeResponse } from '@infra/authorization-client/authorization-api-client';
import { File, S3ClientAdapter } from '@infra/s3-client';
import { H5P_CONTENT_S3_CLIENT_INJECTION_TOKEN, H5P_LIBRARIES_S3_CLIENT_INJECTION_TOKEN } from '@modules/h5p-core';
import { HttpStatus, INestApplication, NotFoundException } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { currentUserFactory } from '@testing/factory/currentuser.factory';
import { TestApiClient } from '@testing/test-api-client';
import { text } from 'node:stream/consumers';
import { H5PEditorTestModule } from '../../h5p-editor-test.module';

describe('H5PEditor Controller (api)', () => {
	let app: INestApplication;
	let contentS3Client: DeepMocked<S3ClientAdapter>;
	let authorizationClientAdapter: DeepMocked<AuthorizationClientAdapter>;

	const baseRoute = '/h5p-editor';

	beforeAll(async () => {
		// H5PAjaxEndpoint, H5PEditor and TemporaryFileStorage are not mocked, so that an upload passes Lumi's real validation and sanitizing.
		const module = await Test.createTestingModule({
			imports: [H5PEditorTestModule],
		})
			.overrideProvider(H5P_CONTENT_S3_CLIENT_INJECTION_TOKEN)
			.useValue(createMock<S3ClientAdapter>())
			.overrideProvider(H5P_LIBRARIES_S3_CLIENT_INJECTION_TOKEN)
			.useValue(createMock<S3ClientAdapter>())
			.overrideProvider(AuthorizationClientAdapter)
			.useValue(createMock<AuthorizationClientAdapter>())
			.compile();

		app = module.createNestApplication();
		await app.init();
		contentS3Client = app.get(H5P_CONTENT_S3_CLIENT_INJECTION_TOKEN);
		authorizationClientAdapter = app.get(AuthorizationClientAdapter);
	});

	afterEach(() => {
		jest.resetAllMocks();
	});

	afterAll(async () => {
		await app.close();
	});

	describe('when uploading a content file via AJAX POST', () => {
		describe('when the file is an SVG with active content', () => {
			const setup = () => {
				const teacherUser = currentUserFactory.withRoleTeacher().build();
				const loggedInClient = TestApiClient.createWithJwt(app, baseRoute, teacherUser);

				const svg = Buffer.from(
					[
						'<?xml version="1.0" encoding="UTF-8"?>',
						'<svg xmlns="http://www.w3.org/2000/svg" width="10" height="20" onload="alert(1)">',
						'<script>alert(2)</script>',
						'<rect width="10" height="20"/>',
						'</svg>',
					].join('\n')
				);
				const field = JSON.stringify({ name: 'file', type: 'image' });

				const storedFiles: { path: string; content: string }[] = [];
				contentS3Client.get.mockRejectedValue(new NotFoundException());
				contentS3Client.create.mockImplementation(async (path: string, file: File) => {
					storedFiles.push({ path, content: await text(file.data) });

					return { $metadata: {} };
				});
				authorizationClientAdapter.getUser.mockResolvedValueOnce({ language: 'de' } as MeResponse);

				return { loggedInClient, teacherUser, svg, field, storedFiles };
			};

			it('should store the sanitized SVG as temporary file', async () => {
				const { loggedInClient, teacherUser, svg, field, storedFiles } = setup();

				const response = await loggedInClient
					.postWithAttachment('ajax?action=files', 'file', svg, 'image.svg')
					.field('contentId', '0')
					.field('field', field);

				expect(response.status).toEqual(HttpStatus.CREATED);
				expect(response.body).toEqual({
					height: 20,
					mime: 'image/svg+xml',
					path: expect.stringMatching(/^images\/image-\w+\.svg#tmp$/),
					width: 10,
				});
				expect(storedFiles).toHaveLength(1);
				expect(storedFiles[0].path).toMatch(
					new RegExp(`^h5p-tempfiles/${teacherUser.userId}/images/image-\\w+\\.svg$`)
				);
				expect(storedFiles[0].content).toContain('<rect');
				expect(storedFiles[0].content).not.toContain('<script');
				expect(storedFiles[0].content).not.toContain('onload');
			});
		});
	});
});
