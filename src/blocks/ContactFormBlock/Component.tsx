'use client'

import { CircleArrowRight } from 'lucide-react'
import NextImage from 'next/image'
import React from 'react'
import { FormProvider } from 'react-hook-form'

import type { ContactFormBlock as ContactFormBlockProps } from '@/payload-types'

import { fields } from '@/blocks/Form/fields'
import { Error } from '@/blocks/Form/Error'
import { Width } from '@/blocks/Form/Width'
import { Label } from '@/components/ui/label'
import { Input } from '@/components/ui/input'
import RichText from '@/components/RichText'
import { Textarea } from '@/components/ui/textarea'
import { Button } from '@/components/ui/button'
import { getMediaUrl } from '@/utilities/getMediaUrl'

import { type SupportedFormField, usePayloadForm } from '../Form/usePayloadForm'

type StyledFieldProps = {
  field: SupportedFormField
}

const StyledField: React.FC<
  StyledFieldProps & {
    errors: ReturnType<typeof usePayloadForm>['formMethods']['formState']['errors']
    register: ReturnType<typeof usePayloadForm>['formMethods']['register']
  }
> = ({ errors, field, register }) => {
  if (
    field.blockType !== 'text' &&
    field.blockType !== 'email' &&
    field.blockType !== 'number' &&
    field.blockType !== 'textarea'
  ) {
    return null
  }

  const label = field.label ?? field.name
  const placeholder =
    'placeholder' in field && typeof field.placeholder === 'string' && field.placeholder.length > 0
      ? field.placeholder
      : label
  const required = Boolean(field.required)

  if (field.blockType === 'textarea') {
    const textareaField = field
    const textareaRows =
      'rows' in textareaField && typeof textareaField.rows === 'number' ? textareaField.rows : 6

    return (
      <Width width={textareaField.width ?? undefined}>
        <Label className="sr-only" htmlFor={textareaField.name}>
          {label}
        </Label>
        <Textarea
          className="min-h-[12rem] rounded-[1.5rem] border border-white/65 bg-white/95 px-5 py-4 font-[family:var(--font-barlow)] text-[0.98rem] text-[#2A261F] shadow-[0_18px_45px_rgba(30,25,14,0.14)] placeholder:text-[#807767] focus-visible:ring-[#A85616]"
          defaultValue={textareaField.defaultValue || undefined}
          id={textareaField.name}
          placeholder={placeholder}
          rows={textareaRows}
          {...register(textareaField.name, { required })}
        />
        {errors[textareaField.name] && <Error name={textareaField.name} />}
      </Width>
    )
  }

  const inputField = field
  const inputName = inputField.name
  const inputType =
    field.blockType === 'email'
      ? 'email'
      : field.blockType === 'number'
        ? /(phone|mobile|cell|tel)/i.test(inputName) || /(phone|mobile|cell|tel)/i.test(label)
          ? 'tel'
          : 'number'
        : 'text'

  return (
    <Width width={inputField.width ?? undefined}>
      <Label className="sr-only" htmlFor={inputName}>
        {label}
      </Label>
      <Input
        className="h-14 rounded-full border border-white/65 bg-white/95 px-5 font-[family:var(--font-barlow)] text-[0.98rem] text-[#2A261F] shadow-[0_18px_45px_rgba(30,25,14,0.14)] placeholder:text-[#807767] focus-visible:ring-[#A85616]"
        defaultValue={
          'defaultValue' in inputField ? (inputField.defaultValue ?? undefined) : undefined
        }
        id={inputName}
        inputMode={inputType === 'tel' ? 'tel' : undefined}
        placeholder={placeholder}
        type={inputType}
        {...register(inputName, {
          pattern: field.blockType === 'email' ? /^\S[^\s@]*@\S+$/ : undefined,
          required,
        })}
      />
      {errors[inputName] && <Error name={inputName} />}
    </Width>
  )
}

export const ContactFormBlock: React.FC<ContactFormBlockProps> = ({
  backgroundImage,
  enableIntro,
  form,
  id,
  introContent,
}) => {
  const { error, formFields, formMethods, hasSubmitted, isLoading, onSubmit, resolvedForm } =
    usePayloadForm(form)

  const {
    formState: { errors },
    handleSubmit,
    register,
  } = formMethods

  if (!resolvedForm) {
    return null
  }

  const backgroundMedia =
    backgroundImage && typeof backgroundImage === 'object' ? backgroundImage : null
  const backgroundUrl =
    backgroundMedia?.url && typeof backgroundMedia.url === 'string'
      ? getMediaUrl(backgroundMedia.url, backgroundMedia.updatedAt)
      : null

  return (
    <section className="container" id={id ? `block-${id}` : undefined}>
      <div className="relative overflow-hidden rounded-[2.2rem] rounded-bl-[3.8rem] rounded-tr-[3.8rem] border border-[#d9d1c2] bg-[#d8d4cc] text-[#211a11] shadow-[0_22px_70px_rgba(34,26,17,0.12)]">
        {backgroundUrl && (
          <div className="absolute inset-0">
            <NextImage
              alt=""
              className="object-cover"
              fill
              sizes="(min-width: 1280px) 1200px, 100vw"
              src={backgroundUrl}
            />
          </div>
        )}

        <div className="relative z-10 px-6 py-10 md:px-10 md:py-12 lg:px-14 lg:py-16">
          <div className="max-w-[36rem]">
            {enableIntro && introContent && !hasSubmitted && (
              <RichText
                className="[&_h1]:font-[family:var(--font-domine)] [&_h1]:text-[clamp(2.75rem,5vw,4.9rem)] [&_h1]:font-semibold [&_h1]:leading-[0.92] [&_h1]:text-[#17120c] [&_h2]:font-[family:var(--font-domine)] [&_h2]:text-[clamp(2.5rem,4.7vw,4.6rem)] [&_h2]:font-semibold [&_h2]:leading-[0.92] [&_h2]:text-[#17120c] [&_p]:mt-3 [&_p]:max-w-[30rem] [&_p]:font-[family:var(--font-barlow)] [&_p]:text-[1rem] [&_p]:leading-[1.55] [&_p]:text-[#4c4336]"
                data={introContent}
                enableGutter={false}
                enableProse={false}
              />
            )}

            <div className="mt-8 max-w-[37rem] md:mt-10">
              <FormProvider {...formMethods}>
                {!isLoading &&
                  hasSubmitted &&
                  resolvedForm.confirmationType === 'message' &&
                  resolvedForm.confirmationMessage && (
                    <div className="rounded-[1.75rem] bg-white/88 p-6 shadow-[0_18px_45px_rgba(30,25,14,0.12)] backdrop-blur-sm">
                      <RichText
                        className="[&_h1]:font-[family:var(--font-domine)] [&_h1]:text-3xl [&_h2]:font-[family:var(--font-domine)] [&_h2]:text-3xl [&_p]:mt-3 [&_p]:font-[family:var(--font-barlow)] [&_p]:text-base [&_p]:leading-[1.55]"
                        data={resolvedForm.confirmationMessage}
                        enableGutter={false}
                        enableProse={false}
                      />
                    </div>
                  )}

                {isLoading && !hasSubmitted && (
                  <p className="rounded-full bg-white/90 px-5 py-3 font-[family:var(--font-barlow)] text-sm font-semibold uppercase tracking-[0.06em] text-[#5d513c] shadow-[0_14px_35px_rgba(30,25,14,0.12)]">
                    Loading, please wait...
                  </p>
                )}

                {error && (
                  <div className="mb-5 rounded-[1.25rem] border border-[#c76637]/30 bg-[#fff0e8] px-4 py-3 font-[family:var(--font-barlow)] text-sm text-[#7a3310] shadow-[0_14px_35px_rgba(30,25,14,0.08)]">
                    {`${error.status || '500'}: ${error.message || ''}`}
                  </div>
                )}

                {!hasSubmitted && (
                  <form
                    className="space-y-5"
                    id={resolvedForm.id}
                    onSubmit={handleSubmit(onSubmit)}
                  >
                    {formFields.map((field, index) => {
                      if (
                        field.blockType === 'text' ||
                        field.blockType === 'email' ||
                        field.blockType === 'number' ||
                        field.blockType === 'textarea'
                      ) {
                        return (
                          <StyledField
                            errors={errors}
                            field={field}
                            key={`${field.blockType}-${'name' in field ? field.name : index}`}
                            register={register}
                          />
                        )
                      }

                      const Field = fields[field.blockType as keyof typeof fields]

                      if (!Field) {
                        return null
                      }

                      const DynamicField = Field as React.ComponentType<
                        SupportedFormField &
                          typeof formMethods & {
                            errors: typeof errors
                            form: typeof resolvedForm
                          }
                      >

                      return (
                        <div key={`${field.blockType}-${'name' in field ? field.name : index}`}>
                          <DynamicField
                            {...field}
                            {...formMethods}
                            errors={errors}
                            form={resolvedForm}
                          />
                        </div>
                      )
                    })}

                    <Button
                      className="rounded-full rounded-tl-[0.6rem] border border-[#f1a200] bg-[#f1a200] px-7 py-6 font-[family:var(--font-barlow)] text-sm font-bold uppercase tracking-[0.04em] text-[#fffaf0] shadow-[0_18px_40px_rgba(140,89,11,0.28)] hover:bg-[#dc9400]"
                      form={resolvedForm.id}
                      type="submit"
                    >
                      <span className="inline-flex items-center gap-3">
                        <CircleArrowRight aria-hidden className="h-5 w-5" strokeWidth={1.75} />
                        <span>{resolvedForm.submitButtonLabel || 'Ask Question'}</span>
                      </span>
                    </Button>
                  </form>
                )}
              </FormProvider>
            </div>
          </div>
        </div>
      </div>
    </section>
  )
}
