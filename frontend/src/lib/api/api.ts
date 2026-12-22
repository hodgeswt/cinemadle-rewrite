import { RequestBuilder, StatusOnly } from "./request.ts";
import { CustomGameDomain, GuessDomain, PossibleMediaDomain } from '$lib/domain.ts';
import { type Result, err, isOk, ok, unwrap, unwrapErr } from "$lib/business/funct/result.ts";
import { HintsResponseDto, MediaDto, PossibleMediaDto, RefreshTokenDto, ValidateTokenDto, GuessDtoList, CustomGameDto, GameSummaryDto, ImageDto, AnonUserIdDto, GuessDto, LoginDto, SignUpErrorDto } from '$lib/datamodel/dto.ts';
import { GuessDtoToDomain, MediaDtoToGuessDomain } from "$lib/mappers.ts";
import { activate } from "../business/typing/activator.ts";
import { withSpanR } from '$lib/trace/trace.ts';
import { isoDateNoTime } from "../util.ts";
import { optOf } from "$lib/business/funct/option.ts";
import { B } from "$lib/business/funct/combinators.ts";
import { Validate } from "$lib/business/typing/validations.ts";

export class Api {
  static readonly PING_LIMIT = 3;

  static async logIn(opts: { email: string, password: string, parentSpan?: string }): Promise<Result<LoginDto, string>> {
    const spanned = B(withSpanR)(optOf<string>)(opts.parentSpan)('Api.login');

    return await spanned(async (span) => {
      return await new RequestBuilder<typeof LoginDto, LoginDto>(LoginDto, span.spanId)
        .To('/api/cinemadle/login')
        .Method('POST')
        .WithBody(JSON.stringify({ email: opts.email, password: opts.password }))
        .Execute();
    })
  }

  static async signUp(opts: { email: string, password: string, parentSpan?: string }): Promise<Result<SignUpErrorDto | null, string>> {
    const spanned = B(withSpanR)(optOf<string>)(opts.parentSpan)('Api.login');

    return await spanned(async (span) => {
      const r = await new RequestBuilder<typeof StatusOnly, StatusOnly>(StatusOnly, span.spanId)
        .To('/api/cinemadle/register')
        .Method('POST')
        .WithBody(JSON.stringify({ email: opts.email, password: opts.password }))
        .WithErrorBody()
        .ExecuteStatusOnly();

      if (isOk(r)) {
        return ok<SignUpErrorDto | null, string>(null)
      }

      try {
        const errMessage = JSON.parse(unwrapErr(r));
        if (Validate(SignUpErrorDto, errMessage)) {
          span.setAttribute('signUpErrors.parsed', true);
          return ok<SignUpErrorDto | null, string>(errMessage as SignUpErrorDto);
        } else {
          span.setAttribute('signUpErrors.parsed', false);
          return err<SignUpErrorDto | null, string>('failed to register; try again later');
        }
      } catch (e) {
        span.addEvent('exception', { 'message': (e as Error).message });
        return err<SignUpErrorDto | null, string>('unable to parse registration failure');
      }
    })
  }

  static async getAnonUserId(parentSpan?: string): Promise<Result<string, string>> {
    const spanned = B(withSpanR)(optOf<string>)(parentSpan)('Api.getAnonUserId');

    return await spanned(async (span) => {
      const r = new RequestBuilder<typeof AnonUserIdDto, string>(AnonUserIdDto, span.spanId)
        .To("/api/cinemadle/anonUserId")
        .WithMapper((x) => ok(x.self))
        .WithoutParsingAsJson();

      return await r.Execute();
    });
  }

  static async ping(parentSpan?: string): Promise<boolean> {
    const spanned = B(withSpanR)(optOf<string>)(parentSpan)('Api.ping');

    const pingResult = await spanned(async (span): Promise<Result<boolean, string>> => {
      const r = new RequestBuilder(StatusOnly, span.spanId).To("healthz");

      let pingCount = 0;

      do {
        span?.setAttribute("Api.ping.count", pingCount);
        const res = await r.ExecuteStatusOnly();
        if (isOk(res) && unwrap(res) == 200) {
          span?.setAttribute("Api.ping.ok", true);
          return ok(true);
        }

        pingCount++;
        await new Promise((x) => setTimeout(x, 300));
      } while (pingCount < Api.PING_LIMIT);

      span?.setAttribute("Api.ping.ok", false);
      return err('ping failed');
    });

    return isOk(pingResult);
  }

  static async getAnswer(opts: { customGameId?: string, userToken?: string, parentSpan?: string }): Promise<Result<GuessDomain, string>> {
    const spanned = B(withSpanR)(optOf<string>)(opts.parentSpan)('Api.getAnswer');

    return await spanned(async (span) => {
      let r = new RequestBuilder<typeof MediaDto, GuessDomain>(MediaDto, span.spanId)
        .To(opts.customGameId ? `/api/custom/${opts.customGameId}/target` : "api/cinemadle/target")
        .WithMapper(x => MediaDtoToGuessDomain(x, true));

      if (opts.customGameId === undefined) {
        r = r.WithQueryParam("date", isoDateNoTime());
      } else if (opts.userToken) {
        r = r.WithAuthorizationToken(opts.userToken);
      }

      const y = await r.Execute();
      span.setAttribute('ok', isOk(y));
      return y;
    });
  }

  static async getPossibleMovies(parentSpan?: string): Promise<Result<PossibleMediaDomain, string>> {
    const spanned = B(withSpanR)(optOf<string>)(parentSpan)('Api.getPossibleMovies');
    return await spanned(async (span) => {
      const y = await new RequestBuilder<typeof PossibleMediaDto, PossibleMediaDomain>(PossibleMediaDto, span.spanId)
        .To("api/cinemadle/movielist")
        .WithMapper(x => activate(PossibleMediaDomain, x.self, span.spanId))
        .Execute();

      span.setAttribute('ok', isOk(y));
      return y;
    });
  }

  static async getHints(opts: { userToken: string, isAnon: boolean, customGameId?: string, parentSpan?: string }): Promise<Result<HintsResponseDto, string>> {
    const spanned = B(withSpanR)(optOf<string>)(opts.parentSpan)('Api.getHintsAnon');
    return await spanned(async (span) => {
      let r = new RequestBuilder<typeof HintsResponseDto, HintsResponseDto>(HintsResponseDto, span.spanId)
        .WithMapper(x => Validate(HintsResponseDto, x) ? ok(x as HintsResponseDto) : err('Unable to validate hints response'));

      if (opts.isAnon) {
        r = r
          .To("/api/cinemadle/hints/anon")
          .WithQueryParam('userId', opts.userToken)
          .WithQueryParam('date', isoDateNoTime());
      } else {
        r = r.WithAuthorizationToken(opts.userToken);

        if (opts.customGameId) {
          r = r.To(`/api/cinemadle/hints/custom/${opts.customGameId}`)
        } else {
          r = r
            .To('/api/cinemadle/hints')
            .WithQueryParam('date', isoDateNoTime());
        }
      }

      const y = await r.Execute();
      span.setAttribute('ok', isOk(y));

      return y;
    });
  }

  static async validateToken(userToken: string, parentSpan?: string): Promise<Result<ValidateTokenDto, string>> {
    const spanned = B(withSpanR)(optOf<string>)(parentSpan)('Api.validateToken');
    return await spanned(async (span) => {
      const y = await new RequestBuilder<typeof ValidateTokenDto, ValidateTokenDto>(ValidateTokenDto, span.spanId)
        .To("api/cinemadle/validate")
        .WithAuthorizationToken(userToken)
        .WithMapper(x => x.self ? ok(x as ValidateTokenDto) : err('Invalid token'))
        .Execute();

      span.setAttribute('ok', isOk(y));
      return y;
    });
  }

  static async refreshToken(refreshToken: string, parentSpan?: string): Promise<Result<RefreshTokenDto, string>> {
    const spanned = B(withSpanR)(optOf<string>)(parentSpan)('Api.refreshToken');
    return await spanned(async (span) => {
      const y = await new RequestBuilder<typeof RefreshTokenDto, RefreshTokenDto>(RefreshTokenDto, span.spanId)
        .To("api/cinemadle/refresh")
        .Method('POST')
        .WithBody(refreshToken)
        .WithMapper(x => Validate(RefreshTokenDto, x, undefined, span) ? ok(x) : err('Unable to validate response'))
        .Execute();

      span.setAttribute('ok', isOk(y));
      return y;
    });
  }

  static async loadPreviousGuesses(opts: { userToken: string, isAnon?: boolean, customGameId?: string, parentSpan?: string }): Promise<Result<GuessDtoList, string>> {
    const spanned = B(withSpanR)(optOf<string>)(opts.parentSpan)('Api.loadPreviousGuesses');

    return await spanned(async (span) => {
      let r = new RequestBuilder<typeof GuessDtoList, GuessDtoList>(GuessDtoList, span.spanId)
        .WithQueryParam("date", isoDateNoTime());

      if (opts.isAnon) {
        r = r
          .To("/api/cinemadle/guesses/anon")
          .WithQueryParam("userId", opts.userToken)
      } else {
        r = r
          .WithAuthorizationToken(opts.userToken)
          .To(opts.customGameId ? `/api/custom/${opts.customGameId}/guesses` : '/api/cinemadle/guesses')
      }

      const y = await r.Execute();
      span.setAttribute('ok', isOk(y));
      return y;
    });
  }

  static async createCustomGame(opts: { id: string, userToken: string, parentSpan?: string }): Promise<Result<CustomGameDomain, string>> {
    const spanned = B(withSpanR)(optOf<string>)(opts.parentSpan)('Api.createCustomGame');
    return await spanned(async (span) => {
      const y = await new RequestBuilder<typeof CustomGameDomain, CustomGameDomain>(CustomGameDomain, span.spanId)
        .To("/api/custom/create")
        .Method('POST')
        .WithBody(JSON.stringify({ id: Number(opts.id) }))
        .WithAuthorizationToken(opts.userToken)
        .Execute();

      span.setAttribute('ok', isOk(y));
      return y;
    });
  }

  static async getCustomGame(opts: { customGameId: string, userToken: string, parentSpan?: string }): Promise<Result<CustomGameDomain, string>> {
    const spanned = B(withSpanR)(optOf<string>)(opts.parentSpan)('Api.getCustomGame');
    return await spanned(async (span) => {
      const y = await new RequestBuilder<typeof CustomGameDto, CustomGameDto>(CustomGameDto, span.spanId)
        .To(`/api/custom/${opts.customGameId}`)
        .WithAuthorizationToken(opts.userToken)
        .Execute();

      span.setAttribute('ok', isOk(y));
      return y;
    });
  }

  static async getGameSummary(opts: { isAnon: boolean, gameId: string, userToken: string, isCustomGame?: boolean, parentSpan?: string }): Promise<Result<GameSummaryDto, string>> {
    const spanned = B(withSpanR)(optOf<string>)(opts.parentSpan)('Api.getGameSummary');

    return await spanned(async (span) => {
      const endpoint =
        opts.isAnon
          ? '/api/cinemadle/gameSummary/anon'
          : (
            opts.isCustomGame
              ? `/api/custom/${opts.gameId}/gameSummary`
              : `/api/cinemadle/gameSummary`
          )

      let r = new RequestBuilder<typeof GameSummaryDto, GameSummaryDto>(GameSummaryDto, span.spanId)
        .To(endpoint);

      r = opts.isCustomGame
        ? r
        : r.WithQueryParam('date', opts.gameId);

      r = opts.isAnon
        ? r.WithQueryParam('userId', opts.userToken)
        : r.WithAuthorizationToken(opts.userToken);

      const y = await r.Execute();
      span.setAttribute('ok', isOk(y));
      return y;
    });
  }

  static async getVisualClue(opts: { isAnon: boolean, gameId: string, userToken: string, isCustomGame?: boolean, parentSpan?: string }): Promise<Result<ImageDto, string>> {
    const spanned = B(withSpanR)(optOf<string>)(opts.parentSpan)('Api.getVisualClue');

    return await spanned(async (span) => {
      const endpoint =
        opts.isAnon
          ? '/api/cinemadle/target/image/anon'
          : (
            opts.isCustomGame
              ? `/api/custom/${opts.gameId}/target/image`
              : `/api/cinemadle/target/image`
          )

      let r = new RequestBuilder<typeof ImageDto, ImageDto>(ImageDto, span.spanId)
        .To(endpoint);

      r = opts.isCustomGame
        ? r
        : r.WithQueryParam('date', opts.gameId);

      r = opts.isAnon
        ? r.WithQueryParam('userId', opts.userToken)
        : r.WithAuthorizationToken(opts.userToken);

      const y = await r.Execute();
      span.setAttribute('ok', isOk(y));
      return y;
    });
  }

  static async guess(opts: { guessId: string, isAnon: boolean, gameId: string, userToken: string, isCustomGame?: boolean, parentSpan?: string }): Promise<Result<GuessDomain, string>> {
    const spanned = B(withSpanR)(optOf<string>)(opts.parentSpan)('Api.guess');

    return await spanned(async (span) => {
      const endpoint =
        opts.isAnon
          ? `/api/cinemadle/guess/anon/${opts.guessId}`
          : (
            opts.isCustomGame
              ? `/api/custom/${opts.gameId}/guess/${opts.guessId}`
              : `/api/cinemadle/guess/${opts.guessId}`
          )

      let r = new RequestBuilder<typeof GuessDto, GuessDomain>(GuessDto, span.spanId)
        .To(endpoint)
        .WithMapper(GuessDtoToDomain);

      r = opts.isCustomGame
        ? r
        : r.WithQueryParam('date', opts.gameId);

      r = opts.isAnon
        ? r.WithQueryParam('userId', opts.userToken)
        : r.WithAuthorizationToken(opts.userToken);

      const y = await r.Execute();
      span.setAttribute('ok', isOk(y));
      return y;
    });
  }
}