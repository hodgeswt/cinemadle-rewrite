import { RequestBuilder, StatusOnly } from "./request.ts";
import { PossibleMediaDomain, type GuessDomain } from '$lib/domain.ts';
import { type Result, err, ok } from "$lib/result.ts";
import { HintsResponseDto, MediaDto, PossibleMediaDto } from '$lib/datamodel/dto.ts';
import { MediaDtoToGuessDomain } from "$lib/mappers.ts";
import { activate } from "../business/typing/activator.ts";
import { withSpan } from '$lib/trace/trace.ts';
import { isoDateNoTime } from "../util.ts";

export class Api {
  static async ping(parentSpan?: string): Promise<boolean> {
    let pingOk = false;
    await withSpan('Api.ping', async (span) => {
      const req = new RequestBuilder(StatusOnly, span.spanId).To("healthz");

      let pingCount = 0;
      const PING_LIMIT = 3;

      do {
        span?.setAttribute("Api.ping.count", pingCount);
        const res = await req.ExecuteStatusOnly();
        if (res.ok && res.data! === 200) {
          pingOk = true;
          span?.setAttribute("Api.ping.ok", true);
          return;
        }

        pingCount++;
        await new Promise((x) => setTimeout(x, 300));
      } while (pingCount < PING_LIMIT);

      span?.setAttribute("Api.ping.ok", false);
    }, parentSpan)

    return pingOk;
  }

  static async getAnswer(date: string, parentSpan?: string): Promise<Result<GuessDomain>> {
    let r = err<GuessDomain>('<UNK>');
    await withSpan('Api.getAnswer', async (span) => {
      r = await new RequestBuilder<typeof MediaDto, GuessDomain>(MediaDto, span.spanId)
        .To("api/cinemadle/target")
        .WithQueryParam("date", date)
        .WithMapper(x => MediaDtoToGuessDomain(x, true))
        .Execute();

      span.setAttribute('ok', r.ok);

    }, parentSpan);

    return r;
  }

  static async getPossibleMovies(parentSpan?: string): Promise<Result<PossibleMediaDomain>> {
    let r = err<PossibleMediaDomain>('<UNK>');
    await withSpan('Api.getPossibleMovies', async (span) => {
      r = await new RequestBuilder<typeof PossibleMediaDto, PossibleMediaDomain>(PossibleMediaDto, span.spanId)
        .To("api/cinemadle/movielist")
        .WithMapper(x => ok(activate(PossibleMediaDomain, x.self, span.spanId).data!))
        .Execute();

      span.setAttribute('ok', r.ok);
    }, parentSpan);

    return r;
  }

  static async getHintsAnon(anonUserId: string, parentSpan?: string): Promise<Result<HintsResponseDto>> {
    let r = err<HintsResponseDto>('<ERR>');
    await withSpan('Api.getHintsAnon', async (span) => {
      r = await new RequestBuilder<typeof HintsResponseDto, HintsResponseDto>(HintsResponseDto, span.spanId)
        .To("api/cinemadle/hints/anon")
        .WithQueryParam('date', isoDateNoTime())
        .WithQueryParam('userId', anonUserId)
        .WithMapper(x => ok(x as HintsResponseDto))
        .Execute();
    }, parentSpan);

    return r;
  }
}